const semaphoreStatuses = {
  queued: "Queued", pending: "Queued", sent: "CarrierSent", failed: "Failed", refunded: "Failed",
};

export function semaphoreSubmissionStatus(payload) {
  const status = Array.isArray(payload) && payload.length === 1 ? payload[0]?.status : null;
  return typeof status === "string" && Object.hasOwn(semaphoreStatuses, status.toLowerCase())
    ? semaphoreStatuses[status.toLowerCase()] : "Unverified";
}

export function describeSmsStatus(status) {
  switch (status?.trim().toLowerCase()) {
    case "queued":
    case "pending":
      return { status: "Pending", deliveryDetail: "Queued or in transit. Sending and handset delivery are unconfirmed." };
    case "sent":
    case "submitted":
      return { status: "Sent", deliveryDetail: "The gateway accepted the request. Carrier handoff and handset delivery are unconfirmed." };
    case "carriersent":
      return { status: "Sent", deliveryDetail: "The provider reported handoff to the carrier. Handset delivery is unconfirmed." };
    case "failed":
      return { status: "Failed", deliveryDetail: "The system recorded a sending failure. A specific failure reason was not stored." };
    default:
      return { status: "Unverified", deliveryDetail: "No verifiable delivery state is available for this record." };
  }
}
