"""
Tests for GET /users/me/league-summaries — the batch endpoint that powers
the Leagues page cards.

Covers: standings rank/tie detection, current tournament resolution,
pick status, pick window logic, and playoff context.
"""

import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models import (
    Golfer,
    League,
    LeagueMember,
    LeagueMemberRole,
    LeagueMemberStatus,
    LeagueTournament,
    Pick,
    PlayoffConfig,
    PlayoffDraftPreference,
    PlayoffPick,
    PlayoffPod,
    PlayoffPodMember,
    PlayoffRound,
    Season,
    Tournament,
    TournamentEntry,
    TournamentEntryRound,
    TournamentStatus,
    User,
)
from app.schemas.user import LeagueSummaryPick
from app.services.auth import hash_password

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_user(db: Session, email: str, display_name: str = "Player") -> User:
    user = User(email=email, password_hash=hash_password("password123"), display_name=display_name)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _make_league(db: Session, creator: User, name: str = "Test League") -> tuple[League, Season]:
    league = League(name=name, created_by=creator.id)
    db.add(league)
    db.flush()
    db.add(
        LeagueMember(
            league_id=league.id,
            user_id=creator.id,
            role=LeagueMemberRole.MANAGER.value,
            status=LeagueMemberStatus.APPROVED.value,
        )
    )
    season = Season(league_id=league.id, year=date.today().year, is_active=True)
    db.add(season)
    db.commit()
    db.refresh(league)
    db.refresh(season)
    return league, season


def _login_headers(client, email: str) -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _register_and_login(client, email: str, display_name: str = "Player") -> dict:
    client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "password123",
            "display_name": display_name,
            "first_name": "Test",
            "last_name": "User",
        },
    )
    return _login_headers(client, email)


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


class TestLeagueSummaries:
    """GET /users/me/league-summaries"""

    def test_empty_when_no_leagues(self, client, auth_headers):
        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json() == []

    def test_returns_league_with_basic_fields(self, client, auth_headers, db):
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 1
        assert data[0]["league_id"] == str(league.id)
        assert data[0]["league_name"] == "Test League"
        assert data[0]["is_manager"] is True
        assert data[0]["member_count"] >= 1

    def test_rank_and_points_with_completed_tournament(self, client, auth_headers, db):
        """After a completed tournament with a scored pick, rank and points should be populated."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date(date.today().year, 1, 6)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Past Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.COMPLETED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))

        golfer = Golfer(pga_tour_id=f"G{uuid.uuid4().hex[:6]}", name="Tiger Woods")
        db.add(golfer)
        db.flush()
        db.add(TournamentEntry(tournament_id=t.id, golfer_id=golfer.id, earnings_usd=500_000))
        db.add(
            Pick(
                league_id=league.id,
                season_id=season.id,
                user_id=user.id,
                tournament_id=t.id,
                golfer_id=golfer.id,
                points_earned=500_000,
            )
        )
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        assert len(data) == 1
        assert data[0]["rank"] == 1
        assert data[0]["total_points"] == 500_000
        assert data[0]["is_tied"] is False

    def test_current_tournament_in_progress(self, client, auth_headers, db):
        """An in_progress tournament should appear as current_tournament."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date.today()
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Live Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.IN_PROGRESS.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        ct = data[0]["current_tournament"]
        assert ct is not None
        assert ct["name"] == "Live Open"
        assert ct["status"] == "in_progress"

    def test_current_tournament_scheduled(self, client, auth_headers, db):
        """A scheduled tournament should appear as current_tournament if no in_progress exists."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date.today() + timedelta(days=7)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Future Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.SCHEDULED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        ct = data[0]["current_tournament"]
        assert ct is not None
        assert ct["name"] == "Future Open"
        assert ct["status"] == "scheduled"

    def test_no_current_tournament_when_all_completed(self, client, auth_headers, db):
        """If all tournaments are completed, current_tournament is null."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date(date.today().year, 1, 6)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Done Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.COMPLETED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        assert data[0]["current_tournament"] is None

    def test_my_pick_populated(self, client, auth_headers, db):
        """If user has a pick for the current tournament, my_pick is populated."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date.today() + timedelta(days=7)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Pick Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.SCHEDULED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))

        golfer = Golfer(pga_tour_id=f"G{uuid.uuid4().hex[:6]}", name="Rory McIlroy")
        db.add(golfer)
        db.flush()
        db.add(
            Pick(
                league_id=league.id,
                season_id=season.id,
                user_id=user.id,
                tournament_id=t.id,
                golfer_id=golfer.id,
            )
        )
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        assert data[0]["my_pick"] is not None
        assert data[0]["my_pick"]["golfer_name"] == "Rory McIlroy"
        assert data[0]["my_pick"]["golfer_pga_tour_id"] == golfer.pga_tour_id

    def test_member_sees_manager_false(self, client, db):
        """A regular member should see is_manager=False."""
        creator = _make_user(db, "sum_creator@test.com", "Creator")
        league, season = _make_league(db, creator)

        headers = _register_and_login(client, "sum_member@test.com", "Member")
        member = db.query(User).filter_by(email="sum_member@test.com").first()
        db.add(
            LeagueMember(
                league_id=league.id,
                user_id=member.id,
                role=LeagueMemberRole.MEMBER.value,
                status=LeagueMemberStatus.APPROVED.value,
            )
        )
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=headers)
        data = resp.json()
        assert len(data) == 1
        assert data[0]["is_manager"] is False

    def test_tied_rank_detected(self, client, db):
        """Two members with the same points should both show is_tied=True."""
        creator = _make_user(db, "tie_creator@test.com", "Creator")
        league, season = _make_league(db, creator)

        member = _make_user(db, "tie_member@test.com", "Member")
        db.add(
            LeagueMember(
                league_id=league.id,
                user_id=member.id,
                role=LeagueMemberRole.MEMBER.value,
                status=LeagueMemberStatus.APPROVED.value,
            )
        )

        start = date(date.today().year, 1, 6)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Tie Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.COMPLETED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))

        golfer_a = Golfer(pga_tour_id=f"G{uuid.uuid4().hex[:6]}", name="GolferA")
        golfer_b = Golfer(pga_tour_id=f"G{uuid.uuid4().hex[:6]}", name="GolferB")
        db.add_all([golfer_a, golfer_b])
        db.flush()
        db.add(TournamentEntry(tournament_id=t.id, golfer_id=golfer_a.id, earnings_usd=100_000))
        db.add(TournamentEntry(tournament_id=t.id, golfer_id=golfer_b.id, earnings_usd=100_000))

        # Both members earn the same points
        db.add(
            Pick(
                league_id=league.id,
                season_id=season.id,
                user_id=creator.id,
                tournament_id=t.id,
                golfer_id=golfer_a.id,
                points_earned=100_000,
            )
        )
        db.add(
            Pick(
                league_id=league.id,
                season_id=season.id,
                user_id=member.id,
                tournament_id=t.id,
                golfer_id=golfer_b.id,
                points_earned=100_000,
            )
        )
        db.commit()

        headers = _login_headers(client, "tie_creator@test.com")
        resp = client.get("/api/v1/users/me/league-summaries", headers=headers)
        data = resp.json()
        assert data[0]["is_tied"] is True
        assert data[0]["rank"] == 1

    def test_multiple_leagues_returned(self, client, auth_headers, db):
        """A user in multiple leagues sees all of them."""
        user = db.query(User).filter_by(email="test@example.com").first()
        _make_league(db, user, name="League One")
        _make_league(db, user, name="League Two")

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        names = {d["league_name"] for d in data}
        assert "League One" in names
        assert "League Two" in names

    def test_effective_multiplier_on_current_tournament(self, client, auth_headers, db):
        """The current tournament should include effective_multiplier from league_tournaments."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        start = date.today() + timedelta(days=7)
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Major Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.SCHEDULED.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id, multiplier=2.0))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        ct = resp.json()[0]["current_tournament"]
        assert ct["effective_multiplier"] == 2.0

    def test_playoff_context_populated(self, client, auth_headers, db):
        """League with active playoff round should populate is_playoff_week and related fields."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        # Create an in-progress tournament that's a playoff round
        start = date.today()
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Playoff Open",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.IN_PROGRESS.value,
        )
        db.add(t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))

        # Create playoff config and round
        config = PlayoffConfig(
            league_id=league.id,
            season_id=season.id,
            is_enabled=True,
            playoff_size=4,
            draft_style="snake",
            picks_per_round=[1],
            status="active",
        )
        db.add(config)
        db.flush()

        round_obj = PlayoffRound(
            playoff_config_id=config.id,
            round_number=1,
            tournament_id=t.id,
            status="drafting",
        )
        db.add(round_obj)
        db.flush()

        # Create pod with user as member
        pod = PlayoffPod(playoff_round_id=round_obj.id, bracket_position=1, status="drafting")
        db.add(pod)
        db.flush()
        db.add(PlayoffPodMember(pod_id=pod.id, user_id=user.id, seed=1, draft_position=1))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        assert data[0]["is_playoff_week"] is True
        assert data[0]["is_in_playoffs"] is True

    def test_preceding_tournament_shown_when_pick_window_closed(self, client, auth_headers, db):
        """When pick window is closed due to a preceding global tournament,
        preceding_tournament_name should be populated."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user)

        # Create a globally in-progress tournament (not in this league)
        global_ip = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Global Live",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=3),
            status=TournamentStatus.IN_PROGRESS.value,
        )
        db.add(global_ip)
        db.flush()

        # Create a scheduled tournament in this league (next week)
        start = date.today() + timedelta(days=7)
        league_t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="League Future",
            start_date=start,
            end_date=start + timedelta(days=3),
            status=TournamentStatus.SCHEDULED.value,
        )
        db.add(league_t)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=league_t.id))
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        data = resp.json()
        assert data[0]["pick_window_open"] is False
        # The preceding tournament name should be populated
        assert data[0]["preceding_tournament_name"] is not None

    def test_golfer_pga_tour_id_defaults_to_null(self):
        assert LeagueSummaryPick(golfer_name="X", is_locked=False).golfer_pga_tour_id is None

    def test_penalty_and_champion_are_per_league(self, client, auth_headers, db):
        """Each league reports its own penalty (negative) and its own champion."""
        user = db.query(User).filter_by(email="test@example.com").first()
        winner = _make_user(db, "champ@example.com", "Champ")
        finished, finished_season = _make_league(db, user, "Finished")
        semis_only, semis_season = _make_league(db, user, "Semis Only")
        _make_league(db, user, "No Playoff")
        finished.no_pick_penalty = -75_000
        semis_only.no_pick_penalty = 0

        def add_bracket(league, season, final_status):
            config = PlayoffConfig(
                league_id=league.id, season_id=season.id, playoff_size=4, status="active"
            )
            db.add(config)
            db.flush()
            rounds = [
                PlayoffRound(playoff_config_id=config.id, round_number=1, status="completed"),
                PlayoffRound(playoff_config_id=config.id, round_number=2, status=final_status),
            ]
            db.add_all(rounds)
            db.flush()
            # Round 1 winners must never be reported as the champion.
            db.add_all(
                [
                    PlayoffPod(
                        playoff_round_id=rounds[0].id, bracket_position=1, winner_user_id=user.id
                    ),
                    PlayoffPod(
                        playoff_round_id=rounds[0].id, bracket_position=2, winner_user_id=winner.id
                    ),
                    PlayoffPod(
                        playoff_round_id=rounds[1].id, bracket_position=1, winner_user_id=winner.id
                    ),
                ]
            )

        add_bracket(finished, finished_season, "completed")
        # A manager override sets the winner while the final is still "locked".
        add_bracket(semis_only, semis_season, "locked")
        db.commit()

        resp = client.get("/api/v1/users/me/league-summaries", headers=auth_headers)
        by_name = {row["league_name"]: row for row in resp.json()}
        assert by_name["Finished"]["playoff_champion_name"] == "Champ"
        assert by_name["Semis Only"]["playoff_champion_name"] is None
        assert by_name["No Playoff"]["playoff_champion_name"] is None
        assert by_name["Finished"]["no_pick_penalty"] == -75_000
        assert by_name["Semis Only"]["no_pick_penalty"] == 0


class TestPlayoffCardFields:
    URL = "/api/v1/users/me/league-summaries"

    def _bracket(self, db, others, *, rounds=1, active=1, seat_user=True):
        """League in a playoff week. Returns (league, user, others, round, pod, tournament)."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user, f"League {uuid.uuid4().hex[:4]}")
        players = [_make_user(db, f"{uuid.uuid4().hex[:8]}@example.com", name) for name in others]
        for player in players:
            db.add(
                LeagueMember(
                    league_id=league.id,
                    user_id=player.id,
                    role=LeagueMemberRole.MEMBER.value,
                    status=LeagueMemberStatus.APPROVED.value,
                )
            )
        t = Tournament(
            pga_tour_id=f"R{uuid.uuid4().hex[:6]}",
            name="Playoff Open",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=3),
            status=TournamentStatus.IN_PROGRESS.value,
        )
        config = PlayoffConfig(
            league_id=league.id, season_id=season.id, playoff_size=2**rounds, status="active"
        )
        db.add_all([t, config])
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=t.id))
        for n in range(1, rounds + 1):
            pr = PlayoffRound(
                playoff_config_id=config.id,
                round_number=n,
                tournament_id=t.id if n == active else None,
                status="completed" if n < active else "drafting" if n == active else "pending",
            )
            db.add(pr)
            if n == active:
                active_round = pr
        db.flush()
        pod = PlayoffPod(playoff_round_id=active_round.id, bracket_position=1, status="drafting")
        db.add(pod)
        db.flush()
        seated = ([user] if seat_user else []) + players
        for seed, player in enumerate(seated, start=1):
            db.add(
                PlayoffPodMember(pod_id=pod.id, user_id=player.id, seed=seed, draft_position=seed)
            )
        db.commit()
        return league, user, players, active_round, pod, t

    def _member(self, db, pod, user):
        return db.query(PlayoffPodMember).filter_by(pod_id=pod.id, user_id=user.id).one()

    @pytest.mark.parametrize(
        "rounds,active,name",
        [
            (1, 1, "Final"),
            (4, 4, "Final"),
            (4, 3, "Semifinal"),
            (4, 2, "Quarterfinal"),
            (4, 1, "Round 1"),
        ],
    )
    def test_round_name(self, client, auth_headers, db, rounds, active, name):
        self._bracket(db, ["Opp"], rounds=rounds, active=active)
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_round_name"] == name
        assert row["playoff_result"] is None

    def test_pod_of_four_leaves_out_departed_member(self, client, auth_headers, db):
        league, _, players, _, _, _ = self._bracket(db, ["A", "B", "C"], rounds=4)
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_opponents"] == ["A", "B", "C"]

        resp = client.delete(
            f"/api/v1/leagues/{league.id}/members/{players[1].id}", headers=auth_headers
        )
        assert resp.status_code == 204
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_opponents"] == ["A", "C"]

        # Rejoining the league does not give the vacated slot back.
        db.add(
            LeagueMember(
                league_id=league.id,
                user_id=players[1].id,
                role=LeagueMemberRole.MEMBER.value,
                status=LeagueMemberStatus.APPROVED.value,
            )
        )
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_opponents"] == ["A", "C"]

    def test_only_own_picks_and_rankings_count(self, client, auth_headers, db):
        _, user, players, _, pod, t = self._bracket(db, ["Opp"])
        mine = Golfer(pga_tour_id="G-mine", name="My Golfer")
        theirs = Golfer(pga_tour_id="G-theirs", name="Their Golfer")
        db.add_all([mine, theirs])
        db.flush()
        me, opp = self._member(db, pod, user), self._member(db, pod, players[0])
        db.add(
            PlayoffDraftPreference(pod_id=pod.id, pod_member_id=opp.id, golfer_id=theirs.id, rank=1)
        )
        for slot, (member, golfer) in enumerate([(me, mine), (opp, theirs)], start=1):
            db.add(
                PlayoffPick(
                    pod_id=pod.id,
                    pod_member_id=member.id,
                    golfer_id=golfer.id,
                    tournament_id=t.id,
                    draft_slot=slot,
                )
            )
        db.commit()

        resp = client.get(self.URL, headers=auth_headers)
        row = resp.json()[0]
        assert row["playoff_rankings_saved"] is False
        assert row["my_playoff_picks"] == [
            {"golfer_name": "My Golfer", "golfer_pga_tour_id": "G-mine", "partner_name": None}
        ]
        assert "Their Golfer" not in resp.text

        db.add(
            PlayoffDraftPreference(pod_id=pod.id, pod_member_id=me.id, golfer_id=mine.id, rank=1)
        )
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_rankings_saved"] is True

    def test_member_not_in_playoffs(self, client, auth_headers, db):
        _, _, players, active_round, pod, _ = self._bracket(db, ["A", "B"], seat_user=False)
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["is_in_playoffs"] is False
        assert row["playoff_round_name"] == "Final"
        assert row["playoff_opponents"] == []
        assert row["playoff_rankings_saved"] is False

        active_round.status = "completed"
        pod.winner_user_id = players[0].id
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_champion_name"] == "A"
        assert row["playoff_result"] is None

    @pytest.mark.parametrize("user_wins", [True, False])
    def test_result_waits_for_final_and_matches_by_id(self, client, auth_headers, db, user_wins):
        # The opponent shares the user's display name, so a name match would be wrong.
        _, user, players, active_round, pod, t = self._bracket(db, ["Test User"])
        winner, loser = (user, players[0]) if user_wins else (players[0], user)
        # Manager override: winner set and loser eliminated while still "locked".
        active_round.status = "locked"
        pod.winner_user_id = winner.id
        self._member(db, pod, loser).is_eliminated = True
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["playoff_result"] is None
        assert row["playoff_champion_name"] is None
        assert row["playoff_opponents"] == ["Test User"]

        # Tournament over, but the round is not scored and advanced yet.
        t.status = TournamentStatus.COMPLETED.value
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["results_pending"] is True
        assert row["playoff_result"] is None

        active_round.status = "completed"
        db.commit()
        row = client.get(self.URL, headers=auth_headers).json()[0]
        assert row["results_pending"] is False
        assert row["playoff_result"] == ("champion" if user_wins else "runner_up")
        assert row["playoff_round_name"] is None
        assert row["playoff_opponents"] == []

    def test_query_count_does_not_grow_with_pod_size(self, client, auth_headers, db):
        def count_queries() -> int:
            statements = []

            def record(conn, cursor, statement, *args):
                statements.append(statement)

            engine = db.get_bind()
            event.listen(engine, "before_cursor_execute", record)
            try:
                assert client.get(self.URL, headers=auth_headers).status_code == 200
            finally:
                event.remove(engine, "before_cursor_execute", record)
            return len(statements)

        league, _, _, _, pod, _ = self._bracket(db, ["A"], rounds=4)
        # A scored tournament, so standings commit their cache during the request.
        past = Tournament(
            pga_tour_id="R-past",
            name="Past Open",
            start_date=date(date.today().year, 1, 1),
            end_date=date(date.today().year, 1, 4),
            status=TournamentStatus.COMPLETED.value,
        )
        db.add(past)
        db.flush()
        db.add(LeagueTournament(league_id=league.id, tournament_id=past.id))
        db.commit()
        season = db.query(Season).filter_by(league_id=league.id).one()
        small = count_queries()
        db.refresh(season)
        assert season.standings_cache is not None

        for seed in (3, 4):
            player = _make_user(db, f"extra{seed}@example.com", f"Extra {seed}")
            db.add(
                LeagueMember(
                    league_id=league.id,
                    user_id=player.id,
                    role=LeagueMemberRole.MEMBER.value,
                    status=LeagueMemberStatus.APPROVED.value,
                )
            )
            db.add(
                PlayoffPodMember(pod_id=pod.id, user_id=player.id, seed=seed, draft_position=seed)
            )
        season.standings_cache = None
        season.standings_cached_at = None
        db.commit()
        assert count_queries() == small


class TestPendingAndHasPlayoffs:
    URL = "/api/v1/users/me/league-summaries"

    def _rows(self, client, auth_headers):
        rows = client.get(self.URL, headers=auth_headers).json()
        return {row["league_name"]: row for row in rows}

    def test_has_playoffs(self, client, auth_headers, db):
        user = db.query(User).filter_by(email="test@example.com").first()
        for name, enabled, size in [("On", True, 4), ("Off", False, 4), ("Zero", True, 0)]:
            league, season = _make_league(db, user, name)
            db.add(
                PlayoffConfig(
                    league_id=league.id, season_id=season.id, is_enabled=enabled, playoff_size=size
                )
            )
        _make_league(db, user, "None")
        db.commit()
        rows = self._rows(client, auth_headers)
        assert {name: row["has_playoffs"] for name, row in rows.items()} == {
            "On": True,
            "Off": False,
            "Zero": False,
            "None": False,
        }

    def test_results_pending_per_league(self, client, auth_headers, db):
        """Pending while earnings are missing, then while a pick is unscored."""
        user = db.query(User).filter_by(email="test@example.com").first()
        league, season = _make_league(db, user, "Waiting")
        # Shares the tournament but has no pick in it.
        shared, _ = _make_league(db, user, "Shared")
        _make_league(db, user, "Unrelated")
        today = date.today()
        t = Tournament(
            pga_tour_id="R-pending",
            name="Just Finished",
            start_date=today - timedelta(days=3),
            end_date=today,
            status=TournamentStatus.COMPLETED.value,
        )
        golfer = Golfer(pga_tour_id="G-pending", name="Leader")
        db.add_all([t, golfer])
        db.flush()
        entry = TournamentEntry(tournament_id=t.id, golfer_id=golfer.id, earnings_usd=None)
        pick = Pick(
            league_id=league.id,
            season_id=season.id,
            user_id=user.id,
            tournament_id=t.id,
            golfer_id=golfer.id,
        )
        db.add_all([entry, pick])
        for lg in (league, shared):
            db.add(LeagueTournament(league_id=lg.id, tournament_id=t.id))
        db.flush()
        db.add(TournamentEntryRound(tournament_entry_id=entry.id, round_number=1))
        db.commit()

        def pending():
            rows = self._rows(client, auth_headers)
            return {name: row["results_pending"] for name, row in rows.items()}

        assert pending() == {"Waiting": True, "Shared": True, "Unrelated": False}
        entry.earnings_usd = 100
        db.commit()
        assert pending() == {"Waiting": True, "Shared": False, "Unrelated": False}
        pick.points_earned = 100
        db.commit()
        assert pending() == {"Waiting": False, "Shared": False, "Unrelated": False}
