import fs from "fs";

export class Serde {
  protected deserialize(instanceData: object): void {
    const keys: string[] = Object.keys(this);

    for (const key of keys) {
      if (
        Object.hasOwn(instanceData, key) &&
        this[key as keyof typeof this] === undefined
      ) {
        this[key as keyof typeof this] =
          instanceData[key as keyof typeof instanceData];
      }
    }
  }
}

export function load(path: string): object {
  return JSON.parse(fs.readFileSync(`city_of_data/${path}`, "utf8"));
}

export function save(path: string, data: object): void {
  fs.writeFileSync(path, JSON.stringify(data));
}
