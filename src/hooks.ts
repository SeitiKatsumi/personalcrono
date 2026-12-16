import { useEffect, useState, useRef } from "react";
import { api } from "./api";
export function useResource(path: string | null, refresh = 0) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const previousPath = useRef(path);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    if (previousPath.current !== path) {
      setData(null);
      previousPath.current = path;
    }
    setLoading(true);
    setError("");
    api(path)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [path, refresh]);
  return { data, error, loading };
}
