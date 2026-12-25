import { handleSchedule } from "@vercel/schedules";
import { hasDb } from "../../../../lib/server/db";
import { sendDue } from "../../../../lib/server/notify";

export const maxDuration = 60;

// Privada en Vercel por el trigger schedule/v1beta de vercel.json: no tiene URL pública.
export const POST = handleSchedule(async () => {
  if (!hasDb()) return;
  console.log("Recordatorios enviados", await sendDue());
});
