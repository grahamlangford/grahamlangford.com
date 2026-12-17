import { useState } from "react";

export default function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      className="rounded border px-3 py-1"
      onClick={() => {
        setCount(c => c + 1);
      }}
    >
      Clicked {count} times
    </button>
  );
}
