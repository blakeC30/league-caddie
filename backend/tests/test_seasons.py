"""Finished seasons, looking back at them, and starting the next one."""

import uuid
from datetime import date, timedelta
from unittest.mock import MagicMock, patch

import pytest
import time_machine

from app.dependencies import require_active_purchase
from app.main import app
from app.models import (
    Golfer,
    League,
    LeagueMember,
    LeaguePurchase,
    LeaguePurchaseEvent,
    LeagueTournament,
    Pick,
    PlayoffConfig,
    Season,
    SeasonMember,
    StripeWebhookFailure,
    Tournament,
    User,
)
from app.routers.stripe_router import _handle_checkout_complete
from app.schemas.stripe_schemas import PRICING_TIERS
from app.services.auth import create_access_token, hash_password
from app.services.scraper import _trim_post_championship_tournaments, full_sync

API = "/api/v1"
THIS, NEXT = 2026, 2027


@pytest.fixture(autouse=True)
def december():
    """The 2026 season has been played and 2027 is published."""
    with time_machine.travel("2026-12-01T12:00:00+00:00"):
        yield


@pytest.fixture
def gated(client):
    """The payment check is off in other tests. These need it."""
    bypass = app.dependency_overrides.pop(require_active_purchase)
    yield client
    app.dependency_overrides[require_active_purchase] = bypass


def _user(db, name: str) -> User:
    user = User(
        email=f"{name}@example.com", password_hash=hash_password("password123"), display_name=name
    )
    db.add(user)
    db.commit()
    return user


def _auth(user: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(str(user.id))}"}


def _tournament(db, name: str, start: date, status: str = "scheduled", purse=None) -> Tournament:
    t = Tournament(
        pga_tour_id=uuid.uuid4().hex[:12],
        name=name,
        start_date=start,
        end_date=start + timedelta(days=3),
        status=status,
        purse_usd=purse,
    )
    db.add(t)
    db.commit()
    return t


def _join(db, league: League, user: User, role: str = "member") -> None:
    db.add(LeagueMember(league_id=league.id, user_id=user.id, role=role, status="approved"))
    db.commit()


class Played:
    """A paid league with a manager and a member, one scored event and the Tour Championship."""

    def __init__(self, db, tier: str = "starter"):
        self.manager, self.member = _user(db, "manager"), _user(db, "member")
        self.league = League(name="Sunday", created_by=self.manager.id, no_pick_penalty=-50_000)
        db.add(self.league)
        db.flush()
        self.season = Season(league_id=self.league.id, year=THIS, is_active=True)
        db.add(self.season)
        db.add(
            LeaguePurchase(
                league_id=self.league.id,
                season_year=THIS,
                tier=tier,
                member_limit=PRICING_TIERS[tier]["member_limit"],
                amount_cents=PRICING_TIERS[tier]["amount_cents"],
                paid_at=self.manager.created_at,
            )
        )
        db.commit()
        _join(db, self.league, self.manager, "manager")
        _join(db, self.league, self.member)
        self.masters = _tournament(db, "Masters Tournament", date(2026, 4, 9), "completed")
        self.finale = _tournament(db, "TOUR Championship", date(2026, 8, 27), "completed")
        golfer = Golfer(pga_tour_id="g1", name="Test Golfer")
        db.add(golfer)
        db.flush()
        for user, points in ((self.manager, 100.0), (self.member, 900.0)):
            db.add(
                Pick(
                    league_id=self.league.id,
                    season_id=self.season.id,
                    user_id=user.id,
                    tournament_id=self.masters.id,
                    golfer_id=golfer.id,
                    points_earned=points,
                )
            )
        for t, multiplier in ((self.masters, 3.0), (self.finale, None)):
            db.add(
                LeagueTournament(
                    league_id=self.league.id, tournament_id=t.id, multiplier=multiplier
                )
            )
        db.commit()
        self.url = f"{API}/leagues/{self.league.id}"


@pytest.fixture
def played(db):
    return Played(db)


@pytest.fixture
def next_year(db):
    return [
        _tournament(db, "The American Express", date(2027, 1, 21)),
        _tournament(db, "Masters Tournament", date(2027, 4, 8), purse=20),
        _tournament(db, "Same Week Open", date(2027, 4, 8), purse=90),
        _tournament(db, "TOUR Championship", date(2027, 8, 26)),
    ]


def _paid(league: League, year: int = NEXT, tier: str = "starter", ref: str = "a") -> dict:
    return {
        "id": f"cs_{ref}",
        "customer": "cus_1",
        "payment_intent": f"pi_{ref}",
        "amount_total": PRICING_TIERS[tier]["amount_cents"],
        "metadata": {
            "league_id": str(league.id),
            "tier": tier,
            "season_year": str(year),
            "is_upgrade": "false",
        },
    }


def _standings(client, played: Played, user: User, year: int | None = None):
    query = f"?season={year}" if year else ""
    return client.get(f"{played.url}/standings{query}", headers=_auth(user))


# --- Closing a season ---------------------------------------------------------------------


def test_leaving_after_the_season_keeps_its_results(client, db, played):
    before = _standings(client, played, played.manager).json()["rows"]
    assert (
        client.delete(f"{played.url}/members/me", headers=_auth(played.member)).status_code == 204
    )

    after = _standings(client, played, played.manager).json()["rows"]
    assert [(r["display_name"], r["total_points"]) for r in after] == [
        (r["display_name"], r["total_points"]) for r in before
    ]
    assert db.query(Pick).filter_by(user_id=played.member.id).count() == 1


def test_leaving_during_the_season_still_deletes_picks(client, db, played):
    played.finale.status = "scheduled"
    db.commit()
    client.delete(f"{played.url}/members/me", headers=_auth(played.member))
    assert db.query(Pick).filter_by(user_id=played.member.id).count() == 0
    assert db.query(SeasonMember).count() == 0


def test_changing_the_penalty_later_does_not_change_a_finished_season(client, played):
    before = _standings(client, played, played.manager).json()["rows"]
    resp = client.patch(
        played.url, json={"no_pick_penalty": -10_000}, headers=_auth(played.manager)
    )
    assert resp.status_code == 200, resp.json()
    after = _standings(client, played, played.manager).json()["rows"]
    assert [r["total_points"] for r in after] == [r["total_points"] for r in before]


def test_season_waits_for_a_missing_score_but_not_forever(client, db, played, next_year):
    db.query(Pick).filter_by(user_id=played.member.id).update({"points_earned": None})
    db.commit()
    renewal = f"{played.url}/renewal"
    with time_machine.travel("2026-09-01T12:00:00+00:00"):
        assert client.get(renewal, headers=_auth(played.member)).json()["season_over"] is False
    with time_machine.travel("2026-09-20T12:00:00+00:00"):
        assert client.get(renewal, headers=_auth(played.member)).json()["season_over"] is True


def test_finished_season_cannot_be_changed(client, played):
    resp = client.put(
        f"{played.url}/tournaments", json={"tournaments": []}, headers=_auth(played.manager)
    )
    assert resp.status_code == 422
    assert "2026 season is over" in resp.json()["detail"]


# --- When the next season can start -------------------------------------------------------


def test_renewal_needs_next_years_schedule(client, db, played):
    renewal = client.get(f"{played.url}/renewal", headers=_auth(played.manager)).json()
    assert renewal["season_over"] is True and renewal["next_season_year"] is None
    _tournament(db, "The American Express", date(2027, 1, 21))
    renewal = client.get(f"{played.url}/renewal", headers=_auth(played.manager)).json()
    assert renewal == {
        "season_year": THIS,
        "season_over": True,
        "next_season_year": NEXT,
        "member_count": 2,
        "tier": "starter",
        "is_free": False,
    }


def _checkout(client, played: Played, user: User, **body):
    customer, session = MagicMock(id="cus_1"), MagicMock(url="https://stripe.test/pay")
    stripe = "app.routers.stripe_router.stripe"
    with (
        patch(f"{stripe}.Customer.create", return_value=customer),
        patch(f"{stripe}.checkout.Session.create", return_value=session) as create,
    ):
        resp = client.post(
            f"{API}/stripe/create-checkout-session",
            json={"league_id": str(played.league.id), "tier": "starter", **body},
            headers=_auth(user),
        )
    return resp, create


def test_renewing_charges_the_full_price_for_next_year(client, played, next_year):
    resp, create = _checkout(client, played, played.manager, renew=True)
    assert resp.status_code == 200, resp.json()
    sent = create.call_args.kwargs
    assert (
        sent["line_items"][0]["price_data"]["unit_amount"]
        == (PRICING_TIERS["starter"]["amount_cents"])
    )
    assert sent["metadata"]["season_year"] == str(NEXT)


def test_members_cannot_renew(client, played, next_year):
    assert _checkout(client, played, played.member, renew=True)[0].status_code == 403


def test_cannot_renew_before_the_season_is_over(client, db, played, next_year):
    played.finale.status = "in_progress"
    db.commit()
    with time_machine.travel("2026-08-28T12:00:00+00:00"):
        resp, create = _checkout(client, played, played.manager, renew=True)
    assert resp.status_code == 422
    create.assert_not_called()


def test_smaller_plan_needs_fewer_members(client, db, next_year):
    played = Played(db, tier="standard")
    limit = PRICING_TIERS["starter"]["member_limit"]
    extra = [_user(db, f"extra{i}") for i in range(limit - 1)]
    for user in extra:
        _join(db, played.league, user)

    resp, create = _checkout(client, played, played.manager, renew=True)
    assert resp.status_code == 422 and str(limit + 1) in resp.json()["detail"]
    create.assert_not_called()

    client.delete(f"{played.url}/members/{extra[0].id}", headers=_auth(played.manager))
    assert _checkout(client, played, played.manager, renew=True)[0].status_code == 200
    # The person removed still counts in the season they played.
    assert len(_standings(client, played, played.manager).json()["rows"]) == limit + 1


def test_cannot_pay_for_a_finished_season(client, played, next_year):
    assert _checkout(client, played, played.manager)[0].status_code == 422
    assert _checkout(client, played, played.manager, tier="pro", upgrade=True)[0].status_code == 422


# --- Starting the next season -------------------------------------------------------------


def test_payment_starts_the_next_season(gated, db, played, next_year):
    db.add(
        PlayoffConfig(
            league_id=played.league.id,
            season_id=played.season.id,
            playoff_size=8,
            draft_style="snake",
            picks_per_round=[2, 1, 1],
        )
    )
    # Playoffs that never ran don't hold the season open past the wait.
    db.commit()
    _handle_checkout_complete(_paid(played.league), db)

    seasons = db.query(Season).order_by(Season.year).all()
    assert [(s.year, s.is_active) for s in seasons] == [(THIS, False), (NEXT, True)]
    schedule = dict(
        db.query(Tournament.name, LeagueTournament.multiplier)
        .join(LeagueTournament)
        .filter(Tournament.start_date >= date(NEXT, 1, 1))
    )
    # One a week, last year's event first, with last year's multiplier.
    assert schedule == {
        "The American Express": 1.0,
        "Masters Tournament": 3.0,
        "TOUR Championship": None,
    }
    config = db.query(PlayoffConfig).filter_by(season_id=seasons[1].id).one()
    assert (config.playoff_size, config.picks_per_round, config.status) == (2, [2, 1, 1], "pending")

    fresh = _standings(gated, played, played.member).json()
    assert fresh["season_year"] == NEXT
    assert {r["total_points"] for r in fresh["rows"]} == {0}
    old = _standings(gated, played, played.member, THIS).json()
    assert old["season_year"] == THIS and old["rows"][0]["display_name"] == "member"
    past = gated.get(f"{played.url}/seasons", headers=_auth(played.member))
    assert past.json() == [THIS]
    mine = gated.get(f"{played.url}/picks/mine", headers=_auth(played.member))
    assert mine.json() == []
    mine = gated.get(f"{played.url}/picks/mine?season={THIS}", headers=_auth(played.member))
    assert len(mine.json()) == 1


def test_starting_mid_season_only_adds_upcoming_tournaments(db, played, next_year):
    with time_machine.travel("2027-05-01T12:00:00+00:00"):
        _handle_checkout_complete(_paid(played.league), db)
    names = (
        db.query(Tournament.name)
        .join(LeagueTournament)
        .filter(Tournament.start_date >= date(NEXT, 1, 1))
    )
    assert [n for (n,) in names] == ["TOUR Championship"]


def test_paying_twice_keeps_one_season_and_flags_the_refund(db, played, next_year):
    _handle_checkout_complete(_paid(played.league, tier="standard", ref="first"), db)
    _handle_checkout_complete(_paid(played.league, tier="starter", ref="second"), db)

    assert db.query(Season).filter_by(year=NEXT).count() == 1
    assert db.query(LeaguePurchase).filter_by(season_year=NEXT).one().tier == "standard"
    assert "pi_second" in db.query(StripeWebhookFailure).one().error_message
    events = db.query(LeaguePurchaseEvent.event_type).filter_by(season_year=NEXT)
    assert sorted(e for (e,) in events) == ["duplicate", "purchase"]
    # Retrying it from the admin page changes nothing.
    _handle_checkout_complete(_paid(played.league, tier="starter", ref="second"), db)
    assert events.count() == 2


def test_admin_league_renews_for_free(client, db, played, next_year):
    url = f"{played.url}/renew"
    assert client.post(url, headers=_auth(played.manager)).status_code == 403
    played.league.is_admin_league = True
    db.commit()
    assert client.post(url, headers=_auth(played.member)).status_code == 403
    resp = client.post(url, headers=_auth(played.manager))
    assert resp.status_code == 200 and resp.json()["season_year"] == NEXT
    # The new season has just begun, so there is nothing more to start.
    assert client.post(url, headers=_auth(played.manager)).status_code == 422


# --- Looking back -------------------------------------------------------------------------


def test_finished_season_stays_open_after_new_year(gated, played, next_year):
    with time_machine.travel("2027-02-01T12:00:00+00:00"):
        assert _standings(gated, played, played.member).status_code == 200


def test_people_who_left_can_only_see_seasons_they_played(client, db, played, next_year):
    client.delete(f"{played.url}/members/me", headers=_auth(played.member))
    past = client.get(f"{API}/users/me/past-leagues", headers=_auth(played.member)).json()
    assert past == [{"league_id": str(played.league.id), "name": "Sunday", "season_year": THIS}]
    _handle_checkout_complete(_paid(played.league), db)

    assert _standings(client, played, played.member, THIS).status_code == 200
    league = client.get(f"{played.url}?season={THIS}", headers=_auth(played.member)).json()
    assert league["invite_code"] == ""
    roster = client.get(f"{played.url}/roster?season={THIS}", headers=_auth(played.member)).json()
    assert len(roster) == 2 and all(r["email"] is None for r in roster)
    assert _standings(client, played, played.member).status_code == 403
    assert _standings(client, played, played.member, NEXT).status_code == 403
    assert _standings(client, played, _user(db, "stranger"), THIS).status_code == 403
    assert _standings(client, played, played.manager, 2020).status_code == 404


# --- Around the edges ---------------------------------------------------------------------


def test_joining_waits_for_the_next_season(client, db, played, next_year):
    newcomer = _auth(_user(db, "newcomer"))
    url = f"{API}/leagues/join/{played.league.invite_code}"
    assert client.get(url, headers=newcomer).json()["finished_season"] == THIS
    assert client.post(url, headers=newcomer).status_code == 403
    _handle_checkout_complete(_paid(played.league), db)
    assert client.get(url, headers=newcomer).json()["finished_season"] is None
    assert client.post(url, headers=newcomer).status_code == 201


def test_only_manager_must_hand_over_first(client, played):
    me = _auth(played.manager)
    assert client.delete(f"{played.url}/members/me", headers=me).status_code == 422
    demote = f"{played.url}/members/{played.manager.id}/role"
    assert client.patch(demote, json={"role": "member"}, headers=me).status_code == 422
    promote = f"{played.url}/members/{played.member.id}/role"
    assert client.patch(promote, json={"role": "manager"}, headers=me).status_code == 200
    assert client.delete(f"{played.url}/members/me", headers=me).status_code == 204


def test_finished_leagues_do_not_count_toward_the_limit(client, db, played, next_year):
    for i in range(4):
        league = League(name=f"Old {i}", created_by=played.manager.id)
        db.add(league)
        db.flush()
        db.add(Season(league_id=league.id, year=THIS, is_active=True))
        _join(db, league, played.manager, "manager")
    resp = client.post(f"{API}/leagues", json={"name": "New"}, headers=_auth(played.manager))
    assert resp.status_code == 201, resp.json()
    assert resp.json()["season_year"] == NEXT


def test_new_leagues_are_sold_for_the_season_with_tournaments_left(client, db, played):
    body = {"name": "New", "tier": "starter", "no_pick_penalty": 0}
    url = f"{API}/stripe/create-league-checkout"
    assert client.get(f"{API}/config").json()["season_on_sale"] is None
    assert client.post(url, json=body, headers=_auth(played.manager)).status_code == 422
    _tournament(db, "The American Express", date(2027, 1, 21))
    assert client.get(f"{API}/config").json()["season_on_sale"] == NEXT


def test_deleting_a_league_deletes_its_past_seasons(client, db, played, next_year):
    _handle_checkout_complete(_paid(played.league), db)
    assert client.delete(played.url, headers=_auth(played.manager)).status_code == 204
    assert db.query(Season).count() == db.query(SeasonMember).count() == 0


def test_trim_leaves_next_season_alone(db, played, next_year):
    _tournament(db, "Fall Event", date(2026, 10, 8))
    _trim_post_championship_tournaments(db)
    db.commit()
    names = {n for (n,) in db.query(Tournament.name)}
    assert "Fall Event" not in names and "The American Express" in names


def test_sync_fetches_next_year_once_this_one_is_over(db, played):
    with (
        patch("app.services.scraper.sync_schedule", return_value={}) as schedule,
        patch("app.services.scraper.sync_tournament", return_value={}),
    ):
        full_sync(db, THIS)
        assert [c.args[1] for c in schedule.call_args_list] == [THIS, NEXT]
        schedule.reset_mock()
        played.finale.status = "scheduled"
        db.commit()
        full_sync(db, THIS)
        assert [c.args[1] for c in schedule.call_args_list] == [THIS]
