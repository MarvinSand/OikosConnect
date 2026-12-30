import './home.css'

// Bereich auf der Startseite: Überschrift + Karten mit engem Abstand. Zeigt keine
// der Karten etwas an (alle liefern null), verschwindet der ganze Bereich samt Überschrift.
export default function HomeSection({ title, action, children, ...rest }) {
  return (
    <section className="home-sec" {...rest}>
      <div className="home-sec-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="home-sec-body">{children}</div>
    </section>
  )
}
