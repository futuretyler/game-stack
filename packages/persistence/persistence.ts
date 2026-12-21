/**
 * Read and replace one text value. Return null for a missing value.
 * Throw or reject if the operation fails.
 */
export type Store = Readonly<{
  read: () => string | null | Promise<string | null>;
  write: (text: string) => void | Promise<void>;
}>;

/**
 * Encode a value as text. Decode only after checking the format, version and contents.
 * Throw on invalid data in either direction.
 * @template Value What the application saves.
 */
export type Codec<Value> = Readonly<{
  encode: (value: Value) => string;
  decode: (text: string) => Value;
}>;

/**
 * A checked value, an empty store, invalid data or a failed read.
 * @template Value What the application saves.
 */
export type LoadResult<Value> =
  | Readonly<{ status: "loaded"; value: Value }>
  | Readonly<{ status: "missing" | "invalid" | "unavailable" }>;

/** Invalid data never reaches storage. An unconfirmed write may have taken effect. */
export type SaveResult = Readonly<{ status: "saved" | "invalid" | "unconfirmed" }>;

/**
 * Run store operations in call order within this instance. Each save captures its value
 * immediately, even while an earlier write is pending. A failed write is never retried.
 * @template Value What the application saves.
 */
export const createPersistence = <Value>(store: Store, codec: Codec<Value>) => {
  let queue = Promise.resolve();
  const enqueue = <Result>(task: () => Promise<Result>): Promise<Result> => {
    const result = queue.then(task);
    queue = result.then(() => undefined);
    return result;
  };

  const load = (): Promise<LoadResult<Value>> =>
    enqueue(async () => {
      let text: string | null;
      try {
        text = await store.read();
      } catch {
        return { status: "unavailable" };
      }
      if (text === null) return { status: "missing" };
      if (typeof text !== "string") return { status: "invalid" };
      try {
        return { status: "loaded", value: codec.decode(text) };
      } catch {
        return { status: "invalid" };
      }
    });

  const encode = (value: Value): string | null => {
    try {
      const text = codec.encode(value);
      if (typeof text !== "string") return null;
      codec.decode(text);
      return text;
    } catch {
      return null;
    }
  };

  const save = (value: Value): Promise<SaveResult> => {
    // Reserve this write before the codec can start another save.
    const result = enqueue<SaveResult>(async () => {
      if (text === null) return { status: "invalid" };
      try {
        await store.write(text);
        return { status: "saved" };
      } catch {
        return { status: "unconfirmed" };
      }
    });
    const text = encode(value);
    return result;
  };

  return { load, save } as const;
};
