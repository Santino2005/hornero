/** El hornero, dibujado de perfil. Decorativo. */
export function Hornero({ size = 96 }: { size?: number }) {
  return (
    <svg className="hornero" width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <path d="M22 70 4 88l7 6 24-12z" fill="#8f3f1d" />
      <path d="M20 72C22 46 44 40 58 34c6-16 34-18 38 2 2 12-3 18-5 28-3 22-22 34-42 32-18-2-30-10-29-24z" fill="#b8693a" />
      <path d="M92 40c1 10-3 16-5 25-3 19-18 29-35 29 20-8 20-26 22-38 1-8 8-14 18-16z" fill="#fbeed6" />
      <path d="M26 72c6-16 22-20 38-16-2 18-14 28-30 26-5-1-9-5-8-10z" fill="#7a3a1e" />
      <path d="M36 78c8-1 15-6 20-13" fill="none" stroke="#b8693a" strokeWidth="3" strokeLinecap="round" />
      <path d="M95 33c8 0 15 3 20 8-7 1-14 1-20-1z" fill="#3a2015" />
      <path d="M70 29c6-4 13-4 18-1" fill="none" stroke="#fbeed6" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="82" cy="36" r="4.2" fill="#2a150d" />
      <circle cx="83.4" cy="34.6" r="1.4" fill="#fff" />
      <path d="M50 95v14m0 0-7 3m7-3 8 3M62 93v16m0 0-7 3m7-3 8 3" fill="none" stroke="#3a2015" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}
