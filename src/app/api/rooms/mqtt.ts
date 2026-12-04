import mqtt from "mqtt";

export async function sendUnlockCommand(topic: string, durationMs = 5000) {
  return new Promise<void>((resolve, reject) => {
    const client = mqtt.connect(process.env.MQTT_BROKER_URL!, {
      username: process.env.MQTT_USERNAME,
      password: process.env.MQTT_PASSWORD,
    });

    client.on("connect", () => {
      const payload = JSON.stringify({
        action: "UNLOCK",
        duration: durationMs,
      });
      client.publish(topic, payload, { qos: 1 }, (err) => {
        client.end();
        if (err) reject(err);
        else resolve();
      });
    });

    client.on("error", (err) => {
      client.end();
      reject(err);
    });
  });
}
