import { Telegraf } from "telegraf";
import { setupStart } from "./handlers/start";
import { setupServices } from "./handlers/services";
import { setupProfile } from "./handlers/profile";
import { setupHistory } from "./handlers/history";
import { setupPromocode } from "./handlers/promocode";
export function wire(bot: Telegraf) {
  setupStart(bot); setupServices(bot); setupProfile(bot); setupHistory(bot); setupPromocode(bot);
}
