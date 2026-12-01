import { endpointsByTag, type OpenApiDocument } from "../openapi";
import { SchemaFields } from "./ApiSchema";

export const SERVICE_REFERENCE_LINKS = [
  { id: "urls", label: "URLs" },
  { id: "controls", label: "Control routes" },
];

export function ServiceReference({
  spec,
  service,
  urls,
  tag,
}: {
  spec: OpenApiDocument;
  service: string;
  urls: string;
  tag: string;
}) {
  const endpoints = endpointsByTag(spec).find(([name]) => name === tag)?.[1] ?? [];
  return (
    <>
      <section className="section" id="urls">
        <h2>URLs</h2>
        <p>
          A world returns these under <code>services.{service}</code>. Use them in place of the real
          hosts.
        </p>
        <SchemaFields schema={{ $ref: `#/components/schemas/${urls}` }} spec={spec} />
      </section>
      <section className="section" id="controls">
        <h2>Control routes</h2>
        <p>
          Routes on the world&apos;s own host act in it the way its users would, and send the
          webhooks the real service would. They take your team&apos;s API key or your makeworlds.dev
          session; <code>user</code> names who acts, by name or id.
        </p>
        <div className="table-scroll">
          <table className="fields">
            <thead>
              <tr>
                <th>Route</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {endpoints.map(({ method, path, operation, anchor }) => (
                <tr key={anchor}>
                  <td>
                    <a href={`/docs/api#${anchor}`}>
                      <code>
                        {method.toUpperCase()} {path}
                      </code>
                    </a>
                  </td>
                  <td>{operation.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
