import { auth } from "../../../../lib/server/auth";

const handle = (request: Request) =>
  auth()?.handler(request) ?? Response.json({ error: "El login no está configurado." }, { status: 404 });

export { handle as GET, handle as POST };
