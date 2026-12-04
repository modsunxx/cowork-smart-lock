import mqtt from 'mqtt';

export async function sendUnlockCommand(topic: string, durationMs = 5000) {
  const brokerUrl = process.env.MQTT_BROKER_URL;
  if (!brokerUrl) {
    throw new Error('MQTT_BROKER_URL is not configured in .env');
  }

  return new Promise<void>((resolve, reject) => {
    const client = mqtt.connect(brokerUrl, {
      username: process.env.MQTT_USERNAME,
      password: process.env.MQTT_PASSWORD,
      connectTimeout: 5000,
    });

    client.on('connect', () => {
      const payload = JSON.stringify({ action: 'UNLOCK', duration: durationMs });
      client.publish(topic, payload, { qos: 1 }, (err) => {
        client.end();
        if (err) reject(err);
        else resolve();
      });
    });

    client.on('error', (err) => {
      client.end();
      reject(err);
    });
  });
}
