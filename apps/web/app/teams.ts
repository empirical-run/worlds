import { useParams } from "react-router";

export function teamPath(teamId: string, path = ""): string {
  return `/teams/${teamId}${path}`;
}

export function useTeamPath(): (path?: string) => string {
  const { teamId } = useParams();
  if (!teamId) {
    throw new Error("useTeamPath needs a /teams/:teamId route");
  }
  return (path) => teamPath(teamId, path);
}
