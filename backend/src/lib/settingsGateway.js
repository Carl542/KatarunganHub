import { semaphoreSubmissionStatus } from "./notificationDelivery.js";

const TEXTBEE = "https://api.textbee.dev/api/v1/gateway";
const SEMAPHORE = "https://api.semaphore.co/api/v4";

export function configuredSmsProvider() {
  if (process.env.TEXTBEE_API_KEY && process.env.TEXTBEE_DEVICE_ID) return "Textbee";
  return process.env.SEMAPHORE_API_KEY ? "Semaphore" : null;
}

export function philippineMobile(value) {
  if (typeof value !== "string" || !/^[+\d(). -]+$/.test(value.trim())) return null;
  const match = value.replace(/[(). -]/g, "").match(/^(?:0|\+?63)?(9\d{9})$/);
  return match ? `0${match[1]}` : null;
}

async function providerJson(url, options) {
  const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  return response.json();
}

function deviceUrl() {
  return `${TEXTBEE}/devices/${encodeURIComponent(process.env.TEXTBEE_DEVICE_ID)}`;
}

export async function verifySmsProvider(provider) {
  if (provider === "Textbee") {
    const result = await providerJson(deviceUrl(), { headers: { "x-api-key": process.env.TEXTBEE_API_KEY } });
    return result?.data?._id === process.env.TEXTBEE_DEVICE_ID && result.data.enabled === true && result.data.apiKeyRevoked !== true;
  }
  const query = new URLSearchParams({ apikey: process.env.SEMAPHORE_API_KEY });
  const result = await providerJson(`${SEMAPHORE}/account?${query}`);
  return Boolean(result?.account_id && String(result.status).toLowerCase() === "active");
}

export async function submitTestSms(provider, number, message) {
  if (provider === "Textbee") {
    const result = await providerJson(`${deviceUrl()}/send-sms`, {
      method: "POST",
      headers: { "x-api-key": process.env.TEXTBEE_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ recipients: [number], message }),
    });
    return result?.data?.success === true && typeof result.data.smsBatchId === "string";
  }
  const body = new URLSearchParams({ apikey: process.env.SEMAPHORE_API_KEY, number, message });
  if (process.env.SEMAPHORE_SENDER_NAME) body.set("sendername", process.env.SEMAPHORE_SENDER_NAME);
  const result = await providerJson(`${SEMAPHORE}/messages`, { method: "POST", body });
  return Boolean(result?.[0]?.message_id) && ["Queued", "CarrierSent"].includes(semaphoreSubmissionStatus(result));
}
