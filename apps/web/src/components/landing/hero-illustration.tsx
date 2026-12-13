import type { ComponentPropsWithoutRef } from "react";

/**
 * IDEAVEN hero illustration — inline copy of
 * /illustrations/ideaven-hero.svg so GSAP can sequence the artwork layers
 * (data-illustration-layer) and float individual pieces
 * (data-illustration-float) without touching React state. Decorative:
 * hidden from assistive technology; the surrounding copy carries meaning.
 */
export function HeroIllustration(
  props: ComponentPropsWithoutRef<"svg">,
) {
  return (
    <svg
      viewBox="0 0 1200 780"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
  <defs>
    <linearGradient id="iv-arch" x1="600" y1="110" x2="600" y2="720" gradientUnits="userSpaceOnUse">
      <stop stopColor="#EFEAFF"/>
      <stop offset="1" stopColor="#DCD2FF"/>
    </linearGradient>
    <radialGradient id="iv-orb" cx="0.35" cy="0.35" r="0.9">
      <stop stopColor="#58C7F0"/>
      <stop offset="1" stopColor="#6C58F5"/>
    </radialGradient>
    <filter id="iv-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.55 0.55 0.55 0 0"/>
    </filter>
  </defs>

  <g data-illustration-layer="backdrop">
    <g data-illustration-parallax="backdrop">
      <path d="M320 720V300Q320 110 600 110Q880 110 880 300V720Z" fill="url(#iv-arch)" stroke="#23203A" strokeWidth="5"/>
      <circle cx="925" cy="168" r="58" fill="#FFC24D" stroke="#23203A" strokeWidth="5"/>
      <path d="M925 86v14M925 236v14M843 168h14M993 168h14M867 110l10 10M973 226l10 10M983 110l-10 10M877 226l-10 10" stroke="#23203A" strokeWidth="5" strokeLinecap="round"/>
      <path d="M40 150Q10 70 90 40Q175 8 212 68Q252 132 190 172Q118 214 40 150Z" fill="#FF9E8A" stroke="#23203A" strokeWidth="5"/>
    </g>
  </g>

  <path d="M-10 712Q300 628 640 696T1210 690V790H-10Z" fill="#B9F1DF" stroke="#23203A" strokeWidth="5"/>
  <path d="M-10 748Q360 686 720 736T1210 730V790H-10Z" fill="#2DD4A3" stroke="#23203A" strokeWidth="5"/>

  <g data-illustration-layer="creator">
    <ellipse cx="470" cy="678" rx="158" ry="18" fill="#23203A" opacity="0.14"/>
    <path d="M402 408Q348 472 372 550Q380 580 410 582L438 568Q404 542 405 494Q406 454 434 426Z" fill="#6C58F5" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
    <path d="M538 418Q604 398 630 326L592 304Q570 366 520 394Q508 410 538 418Z" fill="#6C58F5" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
    <path d="M335 638Q470 598 605 638L622 662Q470 696 318 662Z" fill="#2E2A4D" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
    <ellipse cx="346" cy="650" rx="27" ry="14" fill="#FF7D6B" stroke="#23203A" strokeWidth="5" transform="rotate(-14 346 650)"/>
    <ellipse cx="594" cy="650" rx="27" ry="14" fill="#FF7D6B" stroke="#23203A" strokeWidth="5" transform="rotate(14 594 650)"/>
    <path d="M398 402Q470 370 542 402L574 596Q470 638 366 596Z" fill="#6C58F5" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
    <path d="M432 536h76l-9 44h-58Z" fill="#5743D9" stroke="#23203A" strokeWidth="4.5" strokeLinejoin="round"/>
    <path d="M458 416l-5 32M484 416l5 32" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round"/>
    <circle cx="452" cy="452" r="4.5" fill="#FFFFFF"/>
    <circle cx="490" cy="452" r="4.5" fill="#FFFFFF"/>
    <circle cx="430" cy="574" r="16" fill="#F5B78A" stroke="#23203A" strokeWidth="5"/>
    <circle cx="624" cy="310" r="17" fill="#F5B78A" stroke="#23203A" strokeWidth="5"/>
    <rect x="456" y="340" width="32" height="48" rx="10" fill="#F5B78A" stroke="#23203A" strokeWidth="5"/>
    <path d="M404 302Q398 206 472 202Q546 206 540 302Q544 362 514 378L430 378Q400 358 404 302Z" fill="#3A2B52" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
    <circle cx="472" cy="306" r="47" fill="#F5B78A" stroke="#23203A" strokeWidth="5"/>
    <path d="M425 298Q428 246 472 244Q516 246 519 298Q496 268 472 270Q448 268 425 298Z" fill="#3A2B52"/>
    <circle cx="530" cy="230" r="25" fill="#3A2B52" stroke="#23203A" strokeWidth="5"/>
    <path d="M512 219Q530 207 548 219" stroke="#FF7D6B" strokeWidth="6" strokeLinecap="round"/>
    <path d="M446 292Q455 287 464 292M480 292Q489 287 498 292" stroke="#23203A" strokeWidth="4" strokeLinecap="round"/>
    <path d="M447 306Q455 297 463 306M481 306Q489 297 497 306" stroke="#23203A" strokeWidth="4.5" strokeLinecap="round"/>
    <path d="M472 314Q477 321 471 324" stroke="#23203A" strokeWidth="4" strokeLinecap="round"/>
    <path d="M457 328Q472 341 487 328" stroke="#23203A" strokeWidth="4.5" strokeLinecap="round"/>
    <ellipse cx="439" cy="324" rx="9" ry="5.5" fill="#FF8FA3" opacity="0.85"/>
    <ellipse cx="505" cy="324" rx="9" ry="5.5" fill="#FF8FA3" opacity="0.85"/>
  </g>

  <g data-illustration-layer="laptop">
    <g transform="rotate(-4 560 560)">
      <rect x="435" y="448" width="262" height="182" rx="16" fill="#23203A" stroke="#23203A" strokeWidth="5"/>
      <rect x="449" y="462" width="234" height="154" rx="10" fill="#2E2A55"/>
      <circle cx="566" cy="455" r="3.5" fill="#8F7BFF"/>
      <rect x="467" y="482" width="84" height="9" rx="4.5" fill="#2DD4A3"/>
      <rect x="559" y="482" width="52" height="9" rx="4.5" fill="#58C7F0"/>
      <rect x="467" y="502" width="36" height="9" rx="4.5" fill="#8F7BFF"/>
      <rect x="511" y="502" width="104" height="9" rx="4.5" fill="#FF7D6B"/>
      <rect x="467" y="522" width="66" height="9" rx="4.5" fill="#FFC24D"/>
      <rect x="541" y="522" width="40" height="9" rx="4.5" fill="#FFFFFF" opacity="0.8"/>
      <rect x="467" y="542" width="118" height="9" rx="4.5" fill="#58C7F0"/>
      <rect x="467" y="562" width="48" height="9" rx="4.5" fill="#2DD4A3"/>
      <rect x="523" y="562" width="58" height="9" rx="4.5" fill="#8F7BFF"/>
      <circle cx="656" cy="578" r="19" fill="#2DD4A3" stroke="#23203A" strokeWidth="4.5"/>
      <path d="M650 568L666 578L650 588Z" fill="#FFFFFF" strokeLinejoin="round"/>
      <path d="M418 630H714L738 658Q566 672 394 658Z" fill="#6C58F5" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
      <rect x="540" y="634" width="52" height="7" rx="3.5" fill="#5743D9"/>
    </g>
  </g>

  <g data-illustration-layer="editor">
    <g data-illustration-float="editor">
      <g transform="translate(88 118) rotate(-4 132 89)">
        <rect x="0" y="0" width="264" height="178" rx="16" fill="#FFFFFF" stroke="#23203A" strokeWidth="5"/>
        <circle cx="28" cy="26" r="6.5" fill="#FF7D9C" stroke="#23203A" strokeWidth="3.5"/>
        <circle cx="52" cy="26" r="6.5" fill="#FFB454" stroke="#23203A" strokeWidth="3.5"/>
        <circle cx="76" cy="26" r="6.5" fill="#2DD4A3" stroke="#23203A" strokeWidth="3.5"/>
        <path d="M16 46H248" stroke="#23203A" strokeWidth="3" opacity="0.15"/>
        <rect x="24" y="64" width="70" height="9" rx="4.5" fill="#6C58F5"/>
        <rect x="102" y="64" width="44" height="9" rx="4.5" fill="#58C7F0"/>
        <rect x="44" y="84" width="64" height="9" rx="4.5" fill="#FF7D6B"/>
        <rect x="116" y="84" width="36" height="9" rx="4.5" fill="#2DD4A3"/>
        <rect x="24" y="104" width="52" height="9" rx="4.5" fill="#2DD4A3"/>
        <rect x="84" y="104" width="38" height="9" rx="4.5" fill="#FFC24D"/>
        <rect x="24" y="124" width="80" height="9" rx="4.5" fill="#58C7F0"/>
        <rect x="24" y="144" width="46" height="9" rx="4.5" fill="#8F7BFF"/>
        <path d="M204 62v30q0 10-10 10h-28q-10 0-10-10v-30q0-10 10-10h28q10 0 10 10Z" fill="#FFC24D" stroke="#23203A" strokeWidth="4"/>
        <path d="M180 52q0-13 13-13t13 13" stroke="#23203A" strokeWidth="4" fill="none"/>
        <path d="M150 84l16 3-7 7 6 13-8 4-6-12-9 7Z" fill="#23203A"/>
        <path d="M228 138l3.5 8 8 3.5-8 3.5-3.5 8-3.5-8-8-3.5 8-3.5Z" fill="#FFC24D" stroke="#23203A" strokeWidth="3" strokeLinejoin="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="block">
    <g transform="translate(146 332) rotate(-8)">
      <g data-illustration-float="block-coral">
        <path d="M24 4H46Q46-13 59-13Q72-13 72 4H94Q106 4 106 16V34Q106 46 94 46H24Q12 46 12 34V16Q12 4 24 4Z" fill="#FF7D6B" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <circle cx="34" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="84" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <path d="M52 25H66M59 18V32" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="block">
    <g transform="translate(706 208) rotate(10) scale(0.72)">
      <g data-illustration-float="block-sky">
        <path d="M24 4H46Q46-13 59-13Q72-13 72 4H94Q106 4 106 16V34Q106 46 94 46H24Q12 46 12 34V16Q12 4 24 4Z" fill="#58C7F0" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <circle cx="34" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="84" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <path d="M52 25H66M59 18V32" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="block">
    <g transform="translate(768 352) rotate(7)">
      <g data-illustration-float="block-yellow">
        <path d="M24 4H46Q46-13 59-13Q72-13 72 4H94Q106 4 106 16V34Q106 46 94 46H24Q12 46 12 34V16Q12 4 24 4Z" fill="#FFC24D" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <circle cx="34" cy="25" r="5" fill="#FFFFFF" opacity="0.95"/>
        <circle cx="84" cy="25" r="5" fill="#FFFFFF" opacity="0.95"/>
        <path d="M59 15l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#FFFFFF"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="block">
    <g transform="translate(116 468) rotate(5) scale(0.85)">
      <g data-illustration-float="block-violet">
        <path d="M24 4H46Q46-13 59-13Q72-13 72 4H94Q106 4 106 16V34Q106 46 94 46H24Q12 46 12 34V16Q12 4 24 4Z" fill="#8F7BFF" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <circle cx="34" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="84" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <path d="M59 15l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#FFFFFF"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="block">
    <g transform="translate(848 548) rotate(-6) scale(0.92)">
      <g data-illustration-float="block-mint">
        <path d="M24 4H46Q46-13 59-13Q72-13 72 4H94Q106 4 106 16V34Q106 46 94 46H24Q12 46 12 34V16Q12 4 24 4Z" fill="#2DD4A3" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <circle cx="40" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="78" cy="25" r="5" fill="#FFFFFF" opacity="0.9"/>
        <path d="M52 25H66M59 18V32" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="phone">
    <g transform="translate(908 322) rotate(7 66 132)">
      <g data-illustration-float="phone">
        <ellipse cx="66" cy="278" rx="52" ry="9" fill="#23203A" opacity="0.14"/>
        <rect x="0" y="0" width="132" height="264" rx="28" fill="#23203A" stroke="#23203A" strokeWidth="5"/>
        <rect x="11" y="13" width="110" height="238" rx="19" fill="#FFFFFF"/>
        <rect x="47" y="20" width="38" height="8" rx="4" fill="#23203A"/>
        <circle cx="36" cy="58" r="13" fill="#8F7BFF" stroke="#23203A" strokeWidth="3.5"/>
        <rect x="56" y="50" width="44" height="8" rx="4" fill="#23203A" opacity="0.75"/>
        <rect x="56" y="63" width="30" height="7" rx="3.5" fill="#23203A" opacity="0.35"/>
        <rect x="25" y="88" width="82" height="62" rx="10" fill="#CDF1FD" stroke="#23203A" strokeWidth="3.5"/>
        <path d="M59 108L76 119L59 130Z" fill="#2E9BD6" stroke="#23203A" strokeWidth="3" strokeLinejoin="round"/>
        <rect x="25" y="164" width="82" height="24" rx="12" fill="#FF7D6B" stroke="#23203A" strokeWidth="3.5"/>
        <rect x="25" y="202" width="60" height="8" rx="4" fill="#23203A" opacity="0.3"/>
        <rect x="25" y="216" width="44" height="8" rx="4" fill="#23203A" opacity="0.2"/>
        <circle cx="38" cy="235" r="4.5" fill="#6C58F5"/>
        <circle cx="58" cy="235" r="4.5" fill="#23203A" opacity="0.25"/>
        <circle cx="78" cy="235" r="4.5" fill="#23203A" opacity="0.25"/>
        <circle cx="98" cy="235" r="4.5" fill="#23203A" opacity="0.25"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="island">
    <g transform="translate(1032 142)">
      <g data-illustration-float="island-a">
        <path d="M4 26H124L88 88Q64 104 40 88Z" fill="#9B8CF2" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <ellipse cx="64" cy="24" rx="64" ry="15" fill="#57C785" stroke="#23203A" strokeWidth="5"/>
        <rect x="60" y="-14" width="8" height="22" rx="3" fill="#8A5A33" stroke="#23203A" strokeWidth="3.5"/>
        <circle cx="64" cy="-32" r="19" fill="#2DD4A3" stroke="#23203A" strokeWidth="4.5"/>
        <circle cx="45" cy="-20" r="12" fill="#2DD4A3" stroke="#23203A" strokeWidth="4.5"/>
        <circle cx="83" cy="-20" r="12" fill="#2DD4A3" stroke="#23203A" strokeWidth="4.5"/>
        <path d="M100 18L108-8L116 18Z" fill="#FF7D9C" stroke="#23203A" strokeWidth="3.5" strokeLinejoin="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="island">
    <g transform="translate(52 588) scale(0.72)">
      <g data-illustration-float="island-b">
        <path d="M6 24H104L76 74Q55 88 34 74Z" fill="#FF9E8A" stroke="#23203A" strokeWidth="5" strokeLinejoin="round"/>
        <ellipse cx="55" cy="22" rx="54" ry="13" fill="#57C785" stroke="#23203A" strokeWidth="5"/>
        <path d="M84 14L93-16L102 14Z" fill="#58C7F0" stroke="#23203A" strokeWidth="4" strokeLinejoin="round"/>
        <path d="M28 18Q26 4 16 0M28 18Q30 6 40 2" stroke="#1F9D6B" strokeWidth="4" strokeLinecap="round"/>
      </g>
    </g>
  </g>

  <g data-illustration-layer="orb">
    <g data-illustration-float="orb">
      <circle cx="650" cy="266" r="37" fill="url(#iv-orb)" opacity="0.35"/>
      <path d="M650 220v12M650 300v12M604 266h12M684 266h12M618 234l9 9M673 289l9 9M682 234l-9 9M627 289l-9 9" stroke="#23203A" strokeWidth="4.5" strokeLinecap="round"/>
      <circle cx="650" cy="266" r="24" fill="url(#iv-orb)" stroke="#23203A" strokeWidth="5"/>
      <path d="M650 248L655 261L668 266L655 271L650 284L645 271L632 266L645 261Z" fill="#FFFFFF"/>
    </g>
  </g>

  <g data-illustration-layer="decor">
    <path d="M286 182H306M296 172V192" stroke="#23203A" strokeWidth="5" strokeLinecap="round"/>
    <path d="M876 470H892M884 462V478" stroke="#FF7D6B" strokeWidth="5" strokeLinecap="round"/>
    <circle cx="1062" cy="312" r="13" stroke="#6C58F5" strokeWidth="5"/>
    <path d="M196 238L214 268H178Z" stroke="#58C7F0" strokeWidth="5" strokeLinejoin="round"/>
    <path d="M1006 646q14-16 28 0t28 0t28 0" stroke="#FF7D6B" strokeWidth="5" strokeLinecap="round"/>
    <circle cx="250" cy="640" r="4" fill="#23203A" opacity="0.5"/>
    <circle cx="268" cy="640" r="4" fill="#23203A" opacity="0.5"/>
    <circle cx="286" cy="640" r="4" fill="#23203A" opacity="0.5"/>
    <path d="M330 456l3.5 8 8 3.5-8 3.5-3.5 8-3.5-8-8-3.5 8-3.5Z" fill="#FFC24D" stroke="#23203A" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M760 606l3.5 8 8 3.5-8 3.5-3.5 8-3.5-8-8-3.5 8-3.5Z" fill="#58C7F0" stroke="#23203A" strokeWidth="3" strokeLinejoin="round"/>
  </g>

  <rect x="0" y="0" width="1200" height="780" filter="url(#iv-grain)" opacity="0.05"/>
    </svg>
  );
}
