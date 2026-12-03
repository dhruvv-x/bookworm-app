import { CronJob } from "cron";
import https from "https";

const job = new CronJob("*/14 * * * *", function () {
  https
    .get(process.env.API_URL, (res) => {
      if (res.statusCode === 200) console.log("Keep-alive ping sent");
      else console.log("Keep-alive ping failed", res.statusCode);
    })
    .on("error", (e) => console.error("Error while sending ping", e));
});

export default job;
