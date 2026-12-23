import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";
import { BUTTON_ON_DARK } from "../styles";
import { GolferAvatar } from "./GolferAvatar";
import { TitleStrip } from "./TitleStrip";
import { Trophy } from "./Trophy";

/** A big number and the small label under it. */
export type Fact = [value: string, label: string];

interface BoardGolfer {
  pgaTourId: string;
  name: string;
  /** Beside each of several golfers: "T3 at -2". */
  note?: string | null;
}

interface BoardProps extends Omit<ComponentProps<typeof TitleStrip>, "className"> {
  /** One golfer gets a large photo and takes the place of `title`; several make a list. */
  golfers?: BoardGolfer[];
  trophy?: 1 | 2 | 3;
  label?: string;
  title?: string;
  text?: ReactNode;
  facts?: Fact[];
  /** A tee time: a sentence when the board is narrow, one big number when it is wide. */
  tee?: { text: string; fact: Fact };
  /** The only thing in the bottom strip. No action, no strip. */
  action?: { to: string; label: string };
  /** The season is over: a darker bottom strip. */
  over?: boolean;
}

const PHOTO = "size-28 @xl:size-34";

/** Smaller on phones for a long word, so it doesn't break beside the photo. */
function besidePhoto(title: string): string {
  const longest = Math.max(...title.split(/[\s-]/).map((w) => w.length));
  return longest > 11 || title.length > 24 ? "text-xl" : longest > 9 ? "text-2xl" : "text-[1.8rem]";
}

/** What this week or season means for the member: green strip, white middle, green strip with one button. */
export function Board({ golfers = [], trophy, label, title, text, facts = [], tee, action, over = false, ...strip }: BoardProps) {
  const [golfer, another] = golfers;
  const big = golfer?.name ?? title ?? "";
  const photo = golfer
    ? <GolferAvatar pgaTourId={golfer.pgaTourId} name={golfer.name} className={PHOTO} />
    : trophy && <Trophy place={trophy} className={`${PHOTO} border-2 border-gray-200`} />;
  const numbers = tee ? [tee.fact] : facts;

  return (
    <div className="@container overflow-hidden rounded-xl">
      <TitleStrip {...strip} className="@xl:px-8" />

      <div className="border-x border-gray-200 bg-white px-5 py-5 text-gray-900 last:rounded-b-xl last:border-b @xl:px-8 @4xl:flex @4xl:min-h-32 @4xl:items-center @4xl:justify-between @4xl:gap-10 @4xl:py-6">
        {another ? (
          <div className="flex-1">
            {label && <p className="break-words font-semibold text-gray-600">{label}</p>}
            <ul className="mt-3 grid gap-3 @xl:grid-cols-2 @xl:gap-x-8 @xl:gap-y-5">
              {golfers.map((g) => (
                <li key={g.pgaTourId} className="flex min-w-0 items-center gap-3.5 @xl:gap-5">
                  <GolferAvatar pgaTourId={g.pgaTourId} name={g.name} className="size-19 @4xl:size-26" />
                  <div className="min-w-0">
                    <p className="break-words font-display text-xl @4xl:text-2xl font-bold leading-tight">{g.name}</p>
                    {g.note && <p className="text-gray-600 tabular-nums">{g.note}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-4.5 @xl:gap-7">
            {photo}
            <div className="min-w-0">
              {label && <p className="break-words font-semibold text-gray-600">{label}</p>}
              <p className={`break-words font-display font-bold leading-tight text-balance @xl:text-4xl ${photo ? besidePhoto(big) : "text-[1.8rem]"}`}>{big}</p>
              {text && <div className="mt-1 text-gray-600 tabular-nums text-pretty">{text}</div>}
              {tee && <p className="mt-1 text-gray-600 tabular-nums text-pretty @4xl:hidden">{tee.text}</p>}
            </div>
          </div>
        )}
        {numbers.length > 0 && (
          <dl className={`mt-5 ${tee ? "hidden @4xl:flex" : "flex"} flex-wrap justify-between gap-3 border-t border-gray-200 pt-4 @xl:justify-start @xl:gap-x-12 @4xl:mt-0 @4xl:shrink-0 @4xl:border-0 @4xl:pt-0`}>
            {numbers.map(([value, what]) => (
              <div key={what} className="flex flex-col-reverse justify-end">
                <dt className="text-sm text-gray-600">{what}</dt>
                <dd className={`whitespace-nowrap font-display text-2xl @4xl:text-[2.125rem] font-bold leading-tight ${value.startsWith("-$") ? "text-red-700" : ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {action && (
        <div className={`flex justify-center px-5 py-4.5 @xl:py-3.5 ${over ? "bg-green-900" : "bg-green-700"}`}>
          <Link to={action.to} className={`${BUTTON_ON_DARK} w-full @xl:w-85`}>{action.label}</Link>
        </div>
      )}
    </div>
  );
}
