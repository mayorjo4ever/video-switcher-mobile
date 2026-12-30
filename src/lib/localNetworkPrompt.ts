import { AppState, Platform } from 'react-native';
import { PairingRejectedError } from './signaling';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const PROMPT_DELAY_MS = 1000;
const RETRIES = 3;

/**
 * The first time the app connects to the desktop, iOS asks whether it may use
 * the local network and refuses the connection meanwhile. This tries again
 * once the person has answered, so they do not have to scan the code twice.
 */
export async function connectThroughPrompt(connect: () => Promise<void>): Promise<void> {
  if (Platform.OS !== 'ios') return connect();

  // Any system prompt makes the app "inactive".
  let prompted = false;
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') prompted = true;
  });
  try {
    for (let retry = 0; ; retry++) {
      try {
        return await connect();
      } catch (err) {
        if (err instanceof PairingRejectedError || retry === RETRIES) throw err;
        await sleep(PROMPT_DELAY_MS); // the refusal can come before the prompt
        if (!prompted) throw err;
        while (AppState.currentState !== 'active') await sleep(300);
      }
    }
  } finally {
    subscription.remove();
  }
}
