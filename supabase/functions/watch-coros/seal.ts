/** Criptarea a tot ce deschide contul de la marcă. Cheia (32 de octeți, base64) stă în secretele funcției. */
export async function sealer(secret: string) {
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("WATCH_TOKEN_KEY");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return {
    async seal(value: unknown) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new TextEncoder().encode(JSON.stringify(value));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
      return btoa(String.fromCharCode(...iv, ...sealed));
    },
    async open<T>(text: string): Promise<T> {
      const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    },
  };
}
export type Sealer = Awaited<ReturnType<typeof sealer>>;
