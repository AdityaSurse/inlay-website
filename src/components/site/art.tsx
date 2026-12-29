import { BODY, PIECE } from "./mark";

/* Drawings for the four service cards. All sample data. */
const rows = [["Kiran Stores", "₹18,400"], ["Om Dairy", "₹7,250"], ["Sai Agencies", "₹32,900"]];

export const PaymentsArt = () => (
  <div className="flex w-full max-w-md flex-col gap-3">
    {rows.map(([name, amount], i) => (
      <div key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 bg-white px-5 py-4 text-black" style={{ borderRadius: i === 0 ? "0 34px 0 0" : 0 }}>
        <span className="text-lg font-bold">{name}</span>
        <span className="text-lg font-bold tabular-nums">{amount}</span>
        <span className="relative col-span-2 mt-1 block h-6 text-base">
          <span className="absolute inset-0" style={{ animation: `paid 7s ${i * 0.7}s infinite both` }}>{[9, 4, 21][i]} days late</span>
          <span className="absolute inset-0 font-bold opacity-0" style={{ animation: `paid-on 7s ${i * 0.7}s infinite both` }}>Reminder drafted</span>
        </span>
      </div>
    ))}
  </div>
);

export const RepliesArt = () => (
  <div className="flex w-full max-w-md flex-col gap-4 text-lg font-semibold leading-snug">
    <p className="w-[82%] border-2 border-white px-5 py-4" style={{ borderRadius: "28px 28px 28px 0" }}>Are you open on Sunday?</p>
    <p className="w-[86%] self-end bg-white px-5 py-4 text-black" style={{ borderRadius: "28px 28px 0 28px" }}>Yes, 10 am to 2 pm. Want me to keep your order ready?</p>
    <p className="w-[60%] border-2 border-white px-5 py-4" style={{ borderRadius: "28px 28px 28px 0" }}>Yes please, for 11</p>
  </div>
);

export const DataArt = () => (
  <svg viewBox="0 0 440 340" className="w-full max-w-lg" role="img" aria-label="A paper bill turning into a neat table">
    <path d="M20 20 H170 V300 l-15 -14 -15 14 -15 -14 -15 14 -15 -14 -15 14 -15 -14 -15 14 -15 -14 -15 14 Z" fill="#fff" />
    <g stroke="#000" strokeWidth="7" strokeLinecap="round">
      <path d="M44 56 H112 M44 92 H98 M130 92 H148 M44 122 H108 M130 122 H148 M44 152 H90 M130 152 H148" /><path d="M44 206 H148" strokeDasharray="1 13" /><path d="M44 238 H84 M118 238 H148" strokeWidth="11" />
    </g>
    <path d="M186 160 C216 160 212 160 236 160 M226 147 L240 160 L226 173" fill="none" stroke="#fff" strokeWidth="6" />
    <g fill="#fff"><path d="M256 60 H388 A44 44 0 0 1 420 92 V104 H256 Z" /><rect x="256" y="110" width="94" height="42" /><rect x="356" y="110" width="64" height="42" /><rect x="256" y="158" width="94" height="42" /><rect x="356" y="158" width="64" height="42" /><rect x="256" y="206" width="94" height="42" /><rect x="356" y="206" width="64" height="42" /></g>
    <g stroke="#000" strokeWidth="7" strokeLinecap="round"><path d="M274 131 H326 M374 131 H402 M274 179 H312 M374 179 H402 M274 227 H332 M374 227 H402" /></g>
  </svg>
);

export const CustomArt = () => (
  <svg viewBox="-20 -110 530 530" className="w-full max-w-sm overflow-visible" fill="#fff" role="img" aria-label="The Inlay piece sliding into its place">
    <path d={BODY} /><path d={PIECE} style={{ animation: "slot-in 5s cubic-bezier(.7,0,.2,1) infinite", transformBox: "fill-box" }} />
  </svg>
);
