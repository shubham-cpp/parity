import { Credit } from './Credit';

export function Disclaimer() {
  return (
    <footer className="footer">
      <div className="frame">
        <p>
          Personal portfolio project. Not affiliated with any insurer or insurance platform.
          Carriers, policies, prices and payments are fictional.
        </p>
        <Credit />
      </div>
    </footer>
  );
}
