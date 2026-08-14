/**
 * Sticks to the top for the whole session in test mode. Loud on purpose: the
 * one genuine risk of a sandbox is forgetting you're in it and believing a
 * number you're looking at.
 */
export default function TestDataBanner({ onRevert }: { onRevert: () => void }) {
  return (
    <div className="testbanner">
      <span>
        <b>Test data</b> — sample program, nothing here is saved
      </span>
      <button onClick={onRevert}>Revert to my data</button>
    </div>
  )
}
