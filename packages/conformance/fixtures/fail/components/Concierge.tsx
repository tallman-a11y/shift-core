export default function Concierge() {
  return <Panel speakerName="Will" greeting="Hey Will is here to help." />;
}
declare function Panel(p: { speakerName: string; greeting: string }): JSX.Element;
