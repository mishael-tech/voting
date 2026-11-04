import { loadBallotPage } from "../ballot-data";
import { Ballot } from "../Ballot";

export default async function ReviewPage() {
  const data = await loadBallotPage();
  return <Ballot {...data} view="review" jumpTo={null} />;
}
