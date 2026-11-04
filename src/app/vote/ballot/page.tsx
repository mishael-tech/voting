import { loadBallotPage } from "../ballot-data";
import { Ballot } from "../Ballot";

export default async function BallotPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const [data, sp] = await Promise.all([loadBallotPage(), searchParams]);
  return <Ballot {...data} view="ballot" jumpTo={sp.cat ?? null} />;
}
