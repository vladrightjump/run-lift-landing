import { trialLink, type usePublicTrialStare } from '../../trial';

type Config = ReturnType<typeof usePublicTrialStare>['config'];

/** Antrenamentul programat de bot, cât timp n-a început. */
export function sesiuneaUrmatoare(config: Config, acum: number) {
  const urmatoarea = config?.next_session;
  return urmatoarea && Date.parse(urmatoarea.starts_at) > acum ? urmatoarea : null;
}

/** Linkul spre bot, sau `null` cât nu se poate rezerva nimic. Un bot mai vechi nu trimite câmpul `next_session`. */
export const linkRezervare = (config: Config, acum: number) =>
  config && (sesiuneaUrmatoare(config, acum) || config.next_session === undefined) ? trialLink(config.bot_username) : null;
