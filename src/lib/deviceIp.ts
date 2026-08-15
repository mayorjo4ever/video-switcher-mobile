import * as Network from 'expo-network';

export async function getLocalIpAddress(): Promise<string | null> {
  try {
    const ip = await Network.getIpAddressAsync();
    // expo-network returns "0.0.0.0" when there's no real network connection.
    if (!ip || ip === '0.0.0.0') return null;
    return ip;
  } catch {
    return null;
  }
}
