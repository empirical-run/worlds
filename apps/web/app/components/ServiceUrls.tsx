import type { WorldServices } from "makeworlds";

import { CopyButton } from "./CopyButton";

type Service = NonNullable<WorldServices[keyof WorldServices]>;

export function ServiceUrls({ service }: { service: Service }) {
  return (
    <dl className="url-list">
      {Object.entries(service)
        .filter(([key]) => key !== "title")
        .map(([key, url]) => (
          <div key={key}>
            <dt>
              <code>{key}</code>
            </dt>
            <dd>
              <span className="url">{url}</span>
              <CopyButton text={url} />
            </dd>
          </div>
        ))}
    </dl>
  );
}
