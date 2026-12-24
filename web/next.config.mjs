// The hosted build shares one HTTPS origin with Nest. Local Next.js still
// supports the regular dev and production servers.
const combined = process.env.DUEL_COMBINED === "1";
export default combined
  ? { output: "export", env: { NEXT_PUBLIC_DUEL_COMBINED: "1" } }
  : {};
