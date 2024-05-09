import fs from "fs";

export class Serde {
  private deserialize(instanceData) {
    const keys = Object.keys(this);

    for (let key of keys) {
      if (instanceData.hasOwnProperty(key) && this[key] === undefined) {
        this[key] = instanceData[key]
      }
    }
  }
}

export function load(path: string): object {
  return JSON.parse(fs.readFileSync(`city_of_data/${path}`));
}

export function save(path: string, data: object): void {
  fs.writeFileSync(path, JSON.stringify(data));
}
