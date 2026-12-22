/**
 * Course artwork for the Welcome page, drawn like a yardage book. Decorative only.
 *
 * CourseArt: a hole seen from above. Shapes run past the viewBox on purpose so
 * the fairway can bleed off the screen.
 * PrizeLane, PrizeGreen: prize money as distance along a fairway, ending at one shared green.
 */

import { useId, type CSSProperties } from "react";

const FAIRWAY = "M1148 722C1145 677 1100 716 1072 711C1043 707 1006 698 977 694C947 690 921 695 895 688C870 680 849 661 826 647C803 634 782 614 757 605C733 595 702 602 677 591C653 580 635 556 611 539C587 522 561 504 534 489C508 473 478 460 452 447C425 434 400 423 376 411C352 399 324 388 307 374C290 360 283 336 273 327C263 317 254 321 247 315C240 310 232 300 231 296C229 292 238 293 239 291C241 290 234 293 240 288C245 284 261 275 273 265C284 256 294 241 311 233C327 225 352 222 371 217C389 213 409 218 420 204C430 189 439 151 432 132C426 112 399 94 383 88C367 83 356 96 336 99C317 103 286 104 264 109C241 115 220 121 202 132C184 144 173 162 154 179C136 195 104 210 91 233C79 256 74 289 77 315C79 341 93 365 106 388C120 411 137 436 156 455C175 475 200 488 220 505C240 523 253 545 276 561C299 576 332 584 359 598C386 613 414 629 436 649C459 668 472 697 495 715C517 732 545 740 571 755C597 770 623 789 651 805C678 820 706 831 733 847C760 863 784 886 814 901C845 916 879 931 915 937C950 943 997 931 1027 938C1056 945 1072 1014 1092 978C1112 942 1151 766 1148 722Z";
const BUNKERS = "M602 60C608 55 622 53 630 58C638 63 648 77 652 90C656 103 657 120 655 134C653 148 646 165 638 172C630 179 615 181 608 178C601 175 598 162 597 152C596 142 603 131 603 120C603 109 596 96 596 86C596 76 596 65 602 60ZM376 72C372 65 373 50 378 40C383 31 397 21 408 15C419 9 435 4 446 4C457 4 470 9 474 14C478 19 475 29 470 34C465 39 450 39 442 43C434 47 429 52 423 58C417 64 412 78 404 80C396 82 380 79 376 72ZM582 488C585 481 596 474 606 474C616 474 633 481 644 488C655 495 668 507 674 518C680 529 683 544 680 552C677 560 664 566 656 566C648 566 642 558 634 552C626 546 618 538 610 532C602 526 593 521 588 514C583 507 579 495 582 488Z";

/**
 * All motion on the Welcome page. Without it (reduced motion, no support, no JS) everything rests in its final state.
 * scroll(root) because the page's <main> clips overflow, which makes it the nearest scroller.
 */
const MOTION = `
@media screen and (prefers-reduced-motion: no-preference) {
  @keyframes course-drift { to { transform: translateY(var(--drift)); } }
  @keyframes course-flag { to { transform: skewY(5deg) scaleX(.93); } }
  @keyframes lane-ball { from { transform: translateX(var(--from)); } }
  @keyframes lane-line { from { clip-path: inset(-9px 100% -9px -9px); } to { clip-path: inset(-9px var(--rest) -9px -9px); } }
  .course-flag { transform-box: fill-box; transform-origin: 0 50%; animation: course-flag 1.2s ease-in-out 4 alternate; }
  [data-lane] .lane-ball { animation: lane-ball .7s ease-out var(--delay, 0s) both; }
  [data-lane] .lane-line { animation: lane-line .7s ease-out var(--delay, 0s) both; }
  [data-lane=wait] .lane-ball, [data-lane=wait] .lane-line { animation-play-state: paused; }
  @supports (animation-timeline: scroll()) {
    .course-ground { --drift: 40px; }
    .course-green { --drift: 26px; }
    .course-trees { --drift: 12px; }
    .course-ground, .course-green, .course-trees {
      animation: course-drift linear both;
      animation-timeline: scroll(root);
      animation-range: 0px 900px;
    }
    @media (max-width: 767px) {
      .course-ground { --drift: 30px; }
      .course-green { --drift: 18px; }
    }
  }
}`;

/** Cup, flagstick shadow, flagstick and flag, with the cup at 0,0. */
function Pin({ waving = false }: { waving?: boolean }) {
  return (
    <g>
      <path className="fill-none stroke-lime-600" strokeWidth={4} strokeLinecap="round" d="M1 0l44 16" />
      <ellipse className="fill-green-950" rx={7} ry={4.5} />
      <path className="fill-none stroke-green-950" strokeWidth={4} strokeLinecap="round" d="M0-1V-80" />
      <path className={`fill-amber-400 ${waving ? "course-flag" : ""}`} d="M2-81c15-7 25 5 44-1l-9 16 9 15c-19 6-29-6-44 1z" />
    </g>
  );
}

/** `full` adds the tee shot, surrounding rough, pond, trees and motion; without it only the green end is dressed, and still. */
export function CourseArt({ className = "", full = false }: { className?: string; full?: boolean }) {
  const id = useId();
  return (
    <svg viewBox="0 0 640 900" overflow="visible" className={className} aria-hidden="true">
      <clipPath id={`${id}-fairway`}>
        <path d={FAIRWAY} />
      </clipPath>
      <clipPath id={`${id}-bunkers`}>
        <path d={BUNKERS} />
      </clipPath>
      {full && <style>{MOTION}</style>}
      <g className={full ? "course-ground" : ""}>
        {/* Rough. Phones crop close to the green, where it would leave a hard edge */}
        {full && <path className="fill-green-800 max-xl:hidden" d="M-70 -80C-80 -57 -124 13 -128 60C-132 107 -92 155 -96 200C-100 245 -146 283 -150 330C-154 377 -136 442 -118 480C-100 518 -45 525 -40 560C-35 595 -89 650 -86 690C-83 730 -24 755 -20 800C-16 845 -60 910 -60 960C-60 1010 -27 1077 -20 1100L2000 1100L2000 -80Z" />}
        <path className={`fill-green-800 ${full ? "max-md:hidden" : ""}`} d="M1155 690C1154 636 1106 685 1078 680C1049 675 1013 667 985 663C956 659 931 665 907 658C883 650 862 632 839 618C817 605 797 586 772 577C748 568 719 575 695 564C671 554 652 530 628 513C604 495 577 477 551 462C524 446 495 433 468 420C442 407 418 396 394 384C370 372 341 361 325 347C308 334 303 311 295 303C287 295 281 303 275 301C270 299 263 292 262 293C261 293 270 299 269 303C269 306 256 315 259 313C263 312 277 302 288 294C298 285 307 270 322 263C337 255 362 253 380 248C398 243 416 255 430 234C443 213 472 151 463 122C453 92 396 67 373 58C351 49 348 65 327 68C307 72 276 73 253 79C229 85 206 92 187 104C167 116 156 134 135 153C114 173 77 194 62 221C47 249 42 288 45 319C48 349 63 376 78 403C93 429 114 457 134 479C155 500 181 514 202 532C223 550 235 572 258 587C282 603 315 611 342 626C369 640 397 657 420 676C442 695 455 724 477 741C499 759 527 767 553 782C580 797 608 817 635 833C663 848 691 859 719 876C747 892 772 916 803 931C834 947 871 962 907 968C943 974 991 962 1020 969C1050 976 1063 1056 1085 1010C1108 963 1156 745 1155 690Z" />
        <path className="fill-green-800" d="M624 122C627 147 615 182 599 198C583 215 549 217 526 222C503 226 486 227 463 224C440 222 407 223 389 207C371 191 357 153 356 127C356 100 369 68 384 48C399 27 425 10 448 6C470 1 495 13 517 20C540 27 565 32 583 49C601 66 621 97 624 122Z" />
        {/* Fairway and mowing stripes */}
        <path className="fill-green-700" d={FAIRWAY} />
        <path className="fill-green-600" clipPath={`url(#${id}-fairway)`} d="M1179 579Q1095 844 1061 1121L1017 1109Q1044 835 1122 570ZM1077 565Q997 825 968 1096L911 1080Q946 813 1032 559ZM995 553Q897 800 850 1061L792 1038Q855 784 966 548ZM934 540Q814 767 742 1015L683 983Q764 745 892 528ZM848 513Q715 720 629 950L575 916Q668 694 806 498ZM769 482Q623 666 521 878L474 841Q579 637 727 461ZM679 436Q535 607 434 807L396 776Q489 578 625 408ZM582 388Q450 555 362 749L326 720Q410 531 539 369ZM498 351Q371 507 288 690L251 660Q334 483 461 334ZM417 311Q292 455 210 628L170 599Q251 428 375 286ZM345 268Q214 402 125 566L65 511Q181 367 333 261ZM335 271Q162 323 10 422L-13 311Q158 273 333 287ZM312 341Q183 231 27 165L112 86Q225 206 295 356ZM317 338Q267 185 171 57L236 35Q314 167 342 317ZM378 296Q362 153 296 25L344 20Q406 141 417 275Z" />
        {full && <path className="fill-sky-300 stroke-green-700 max-md:hidden" strokeWidth={10} d="M318 676C327 665 335 654 346 650C357 646 373 650 384 654C395 658 400 670 410 676C420 682 435 683 444 690C453 697 463 710 464 720C465 730 457 745 448 752C439 759 423 763 410 764C397 765 384 757 372 758C360 759 351 770 340 770C329 770 312 765 304 756C296 747 288 731 290 718C292 705 309 687 318 676Z" />}
      </g>
      {full && (
        <g className="course-trees">
          <path className="fill-green-950 max-xl:hidden" d="M278 36a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M298 18a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M332 30a16 16 0 1 0 32 0a16 16 0 1 0 -32 0M540 748a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M566 728a30 30 0 1 0 60 0a30 30 0 1 0 -60 0M602 750a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M580 768a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M696 74a30 30 0 1 0 60 0a30 30 0 1 0 -60 0M724 52a32 32 0 1 0 64 0a32 32 0 1 0 -64 0M760 78a28 28 0 1 0 56 0a28 28 0 1 0 -56 0M738 96a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M896 60a34 34 0 1 0 68 0a34 34 0 1 0 -68 0M940 44a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M934 80a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M742 330a28 28 0 1 0 56 0a28 28 0 1 0 -56 0M776 312a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M784 342a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M898 480a32 32 0 1 0 64 0a32 32 0 1 0 -64 0M880 458a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M-602 744a30 30 0 1 0 60 0a30 30 0 1 0 -60 0M-570 722a34 34 0 1 0 68 0a34 34 0 1 0 -68 0M-528 748a30 30 0 1 0 60 0a30 30 0 1 0 -60 0M-566 764a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M-484 762a22 22 0 1 0 44 0a22 22 0 1 0 -44 0" />
          <path className="fill-green-700 max-xl:hidden" d="M279 32a18 18 0 1 0 36 0a18 18 0 1 0 -36 0M299 14a19 19 0 1 0 38 0a19 19 0 1 0 -38 0M333 27a13 13 0 1 0 26 0a13 13 0 1 0 -26 0M542 744a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M568 723a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M604 746a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M581 764a19 19 0 1 0 38 0a19 19 0 1 0 -38 0M698 69a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M726 47a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M762 74a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M739 92a18 18 0 1 0 36 0a18 18 0 1 0 -36 0M898 55a27 27 0 1 0 54 0a27 27 0 1 0 -54 0M942 40a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M935 76a19 19 0 1 0 38 0a19 19 0 1 0 -38 0M744 326a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M777 308a19 19 0 1 0 38 0a19 19 0 1 0 -38 0M785 338a18 18 0 1 0 36 0a18 18 0 1 0 -36 0M900 475a26 26 0 1 0 52 0a26 26 0 1 0 -52 0M881 454a18 18 0 1 0 36 0a18 18 0 1 0 -36 0M-600 739a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M-568 717a27 27 0 1 0 54 0a27 27 0 1 0 -54 0M-526 743a24 24 0 1 0 48 0a24 24 0 1 0 -48 0M-564 760a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M-483 758a18 18 0 1 0 36 0a18 18 0 1 0 -36 0" />
        </g>
      )}
      <g className={full ? "course-green" : ""}>
        {/* Putting surface: collar, green, slope lines */}
        <path className="fill-green-600" d="M592 122C593 140 579 163 567 176C555 188 533 194 517 197C501 200 487 198 470 195C454 193 434 193 420 181C405 170 386 145 384 126C382 106 394 77 406 63C419 50 444 46 461 43C478 41 493 45 510 49C527 52 549 53 562 65C576 78 591 104 592 122Z" />
        <path className="fill-lime-300" d="M578 122C579 138 566 158 556 168C545 178 526 182 513 184C499 186 488 184 474 182C460 180 443 182 430 172C418 163 400 142 398 125C396 108 407 83 418 72C429 60 451 58 466 56C481 55 492 59 506 62C520 65 539 64 551 74C563 84 577 106 578 122Z" />
        <path className="fill-none stroke-lime-500" strokeWidth={1.5} d="M521 126C521 136 513 148 507 154C500 161 488 163 480 164C472 166 465 164 456 163C448 162 437 163 429 157C421 151 410 138 409 128C408 118 414 102 421 95C428 88 442 86 451 85C460 84 467 87 476 89C485 91 497 90 504 96C512 102 520 116 521 126ZM482 128C483 133 479 139 476 142C472 145 467 146 463 147C459 147 455 147 451 146C447 145 442 146 438 143C434 140 429 134 428 129C428 124 431 116 434 113C438 109 444 109 449 108C453 108 457 109 461 110C465 111 471 111 474 114C478 117 482 123 482 128Z" />
        {/* Bunkers: darker sand shows along the lower edge */}
        <path className="fill-amber-200" d={BUNKERS} />
        <g clipPath={`url(#${id}-bunkers)`}>
          <path className="fill-amber-100" transform="translate(-2 -7)" d={BUNKERS} />
        </g>
        {/* Line of play */}
        <path
          className="fill-none stroke-white"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray="2 11"
          d={full ? "M1047 835Q738 752 250 330Q330 170 500 128" : "M250 330Q330 170 500 128"}
        />
        {/* Welcome mirrors the art (the hero only below xl), so flip the pin back: flags always fly right */}
        <g transform="translate(511 128)">
          <g className={full ? "max-xl:-scale-x-100" : "-scale-x-100"}>
            <Pin waving={full} />
          </g>
        </g>
      </g>
    </svg>
  );
}

/** One fairway. The left edge is $0 and the right edge is the winner's prize, where the pin stands. `shift` slides the mowing pattern so stacked lanes differ. */
export function PrizeLane({ percent, shift = 0 }: { percent: number; shift?: number }) {
  const id = useId();
  return (
    <div className="relative h-11" style={{ "--from": `-${percent}%`, "--rest": `${100 - percent}%` } as CSSProperties} aria-hidden="true">
      <svg width="100%" height="100%" overflow="visible" className="absolute inset-0">
        <defs>
          <clipPath id={`${id}-band`}>
            <path d="M0 6C60 -2 100 -1 160 3S260 14 320 6V38C260 46 220 45 160 41S60 30 0 38Z" />
          </clipPath>
          <pattern id={`${id}-mown`} patternUnits="userSpaceOnUse" x={-20 - shift} width={320} height={44}>
            <g clipPath={`url(#${id}-band)`}>
              <path className="fill-green-700" d="M0 0H320V44H0Z" />
              <path className="fill-green-600" d="M0 44Q8 20 26 0H66Q48 20 40 44ZM80 44Q88 20 106 0H146Q128 20 120 44ZM160 44Q168 20 186 0H226Q208 20 200 44ZM240 44Q248 20 266 0H306Q288 20 280 44Z" />
            </g>
          </pattern>
        </defs>
        <rect x={-20} width="100%" height={44} rx={18} fill={`url(#${id}-mown)`} />
      </svg>
      {/* Above PrizeGreen, so the winning ball sits on it. Line and ball are separate so each can animate once. */}
      <svg width="100%" height="100%" overflow="visible" className="lane-line absolute inset-0 z-20">
        <line className="stroke-white" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 9" x1={0} y1={22} x2={`${percent}%`} y2={22} />
      </svg>
      {percent === 100 && (
        <svg width="100%" height="100%" overflow="visible" className="absolute inset-0 z-20">
          <svg x="100%" y={14} overflow="visible">
            {/* Smaller on phones so the flag fits beside the edge */}
            <g className="max-sm:scale-75">
              <Pin />
            </g>
          </svg>
        </svg>
      )}
      <svg width="100%" height="100%" overflow="visible" className="lane-ball absolute inset-0 z-20">
        <circle className="fill-green-950" cx={`${percent}%`} cy={25} r={8.5} />
        <circle className="fill-white" cx={`${percent}%`} cy={22} r={8.5} />
      </svg>
    </div>
  );
}

/** The green shared by every PrizeLane. Stretches to the height of the lanes. */
export function PrizeGreen({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 520" preserveAspectRatio="none" className={className} aria-hidden="true">
      <path className="fill-green-600" d="M104 2C150 0 184 30 193 84C201 134 192 180 193 236C194 298 202 344 194 408C186 474 150 519 102 518C52 517 14 484 7 420C1 356 14 308 13 250C12 190 0 146 6 94C13 38 54 4 104 2Z" />
      <path className="fill-lime-300" d="M104 16C142 15 170 42 177 90C184 138 176 182 177 238C178 298 185 342 178 402C171 460 142 504 102 503C60 502 30 474 23 416C18 356 30 308 29 250C28 192 16 148 22 100C29 50 62 18 104 16Z" />
      <path className="fill-none stroke-lime-500" strokeWidth={1.5} vectorEffect="non-scaling-stroke" d="M112 176C146 182 158 236 158 296C160 350 166 384 152 430C138 474 72 478 50 436C34 398 46 352 50 300C54 246 72 170 112 176ZM114 236C134 244 138 288 138 326C138 366 142 392 130 420C116 444 82 442 70 416C60 388 70 350 74 314C78 276 92 230 114 236Z" />
    </svg>
  );
}

/** Sand and trees beside PrizeGreen. */
export function PrizeRough({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 90 520" className={className} aria-hidden="true">
      <clipPath id={`${id}-sand`}>
        <path d="M50 120C66 116 80 130 76 146C74 156 84 164 82 182C80 202 62 212 52 202C44 195 34 204 24 194C12 182 18 164 30 160C40 156 34 146 34 138C34 128 40 122 50 120Z" />
      </clipPath>
      <g clipPath={`url(#${id}-sand)`}>
        <path className="fill-amber-200" d="M0 100H90V220H0Z" />
        <path className="fill-amber-100" transform="translate(-1 -6)" d="M50 120C66 116 80 130 76 146C74 156 84 164 82 182C80 202 62 212 52 202C44 195 34 204 24 194C12 182 18 164 30 160C40 156 34 146 34 138C34 128 40 122 50 120Z" />
      </g>
      <path className="fill-green-950" d="M22 422a22 22 0 1 0 44 0a22 22 0 1 0-44 0M42 398a24 24 0 1 0 48 0a24 24 0 1 0-48 0M56 432a18 18 0 1 0 36 0a18 18 0 1 0-36 0" />
      <path className="fill-green-700" d="M23 418a18 18 0 1 0 36 0a18 18 0 1 0-36 0M43 394a19 19 0 1 0 38 0a19 19 0 1 0-38 0M57 429a14 14 0 1 0 28 0a14 14 0 1 0-28 0" />
    </svg>
  );
}
