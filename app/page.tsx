import { Philsa } from "./components/philsa";
import { jeddahDate } from "@/lib/play";

export const dynamic = "force-dynamic";

export default function Home() {
  return <Philsa today={jeddahDate()} />;
}
