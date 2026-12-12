import { createServer } from "node:net";

export function loopbackPort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (!address || typeof address === "string")
          reject(new Error("Loopback port unavailable"));
        else resolve(address.port);
      });
    });
  });
}
