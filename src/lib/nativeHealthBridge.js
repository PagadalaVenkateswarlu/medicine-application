import { Capacitor } from "@capacitor/core";

export function nativeHealthPlatform() {
  if (!Capacitor.isNativePlatform()) return "web";
  return Capacitor.getPlatform();
}

export async function requestVitalsIngestion() {
  const platform = nativeHealthPlatform();
  if (platform === "android") {
    return {
      status: "provider_not_configured",
      provider: "Android Health Connect",
      supports: ["blood_pressure", "blood_glucose", "heart_rate", "spo2"],
      readings: [],
    };
  }
  if (platform === "ios") {
    return {
      status: "provider_not_configured",
      provider: "Apple HealthKit",
      supports: ["blood_pressure", "blood_glucose", "heart_rate", "spo2"],
      readings: [],
    };
  }
  return {
    status: "unsupported",
    provider: "browser",
    supports: [],
    readings: [],
  };
}
