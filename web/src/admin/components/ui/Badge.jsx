// Small status pill. tone: ok | warn | danger | info | neutral
export default function Badge({ tone = 'neutral', children }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}
