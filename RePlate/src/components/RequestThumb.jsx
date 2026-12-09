import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import "./RequestThumb.css";

const FOOD_LISTINGS_COLLECTION = "foodListings";

// A request copies the listing photo when it is created, so newer requests carry
// their own image. Requests created before that field existed have none, and the
// photo is then resolved from the listing they were made from.
//
// Both maps are keyed by listing id: a resolved entry is the photo (or null for
// "read it, there was no photo"), and a pending entry is the read that is already
// on its way. A list of orders therefore performs at most one read per listing.
const imageCache = new Map();
const pendingReads = new Map();

function usableImage(value) {
  return typeof value === "string" && value.trim() !== "" ? value : "";
}

// Firestore images are stored as base64 data URLs, but the field is only usable
// when it is a non-empty string, so anything else counts as "no photo".
function imageFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot.exists !== "function") return null;
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  return usableImage(data?.image) || null;
}

function readListingImage(listingId) {
  const pending = pendingReads.get(listingId);
  if (pending) return pending;

  const read = (async () => {
    let image = null;
    let readable = true;
    try {
      const snapshot = await getDoc(doc(db, FOOD_LISTINGS_COLLECTION, listingId));
      image = imageFromSnapshot(snapshot);
    } catch {
      // Permission denied, offline, or a deleted listing all just mean "no
      // photo". The failure is not cached, so a later mount can try again.
      readable = false;
    } finally {
      pendingReads.delete(listingId);
    }

    if (readable) imageCache.set(listingId, image);
    return image;
  })();

  pendingReads.set(listingId, read);
  return read;
}

export default function RequestThumb({ request, size, className = "", style }) {
  const directImage = usableImage(request?.image);
  const listingId =
    typeof request?.listingId === "string" ? request.listingId.trim() : "";

  // Kept keyed by listing id so switching to another request can never show the
  // previous listing's photo.
  const [resolved, setResolved] = useState(null);

  // Remembers which image broke instead of a boolean, so a different request
  // with a working photo is not stuck on the placeholder.
  const [failedImage, setFailedImage] = useState(null);

  // Only the two primitives matter: a parent re-render must not restart the read.
  useEffect(() => {
    if (directImage || !listingId) return undefined;

    // The cache already knows the answer, and the render below reads it, so
    // there is nothing left to wait for.
    if (imageCache.has(listingId)) return undefined;

    let cancelled = false;
    readListingImage(listingId).then((image) => {
      if (cancelled) return;
      setResolved({ listingId, image });
    });

    return () => {
      cancelled = true;
    };
  }, [directImage, listingId]);

  // A card mounted after a sibling resolved the same listing finds the photo in
  // the cache straight away; otherwise this render follows the state above.
  const cachedImage = listingId ? usableImage(imageCache.get(listingId)) : "";
  const fallbackImage =
    resolved && resolved.listingId === listingId
      ? usableImage(resolved.image)
      : cachedImage;
  const src = directImage || fallbackImage;
  const showImage = Boolean(src) && failedImage !== src;

  // "No answer yet" means the listing read is genuinely still in flight: nothing
  // is cached for this listing and this card has not been told the outcome. A
  // denied or absent photo is an answer too, so the placeholder wins in that case
  // instead of a skeleton that would never end.
  const cacheHasAnswer = listingId ? imageCache.has(listingId) : false;
  const resolvedHere =
    Boolean(listingId) && resolved?.listingId === listingId;
  const awaitingImage =
    !directImage && Boolean(listingId) && !cacheHasAnswer && !resolvedHere;

  const alt = `${request?.foodName || "Requested food"} from ${
    request?.businessName || "the business"
  }`;

  // The CSS default size applies unless the caller asks for an exact one.
  const sizedStyle =
    typeof size === "number" && Number.isFinite(size)
      ? { width: `${size}px`, height: `${size}px` }
      : null;
  const thumbStyle = sizedStyle || style ? { ...sizedStyle, ...style } : undefined;
  const classes = `request-thumb ${className}`.trim();

  if (showImage) {
    return (
      <img
        className={classes}
        src={src}
        alt={alt}
        style={thumbStyle}
        onError={() => setFailedImage(src)}
      />
    );
  }

  // While the listing photo is on its way the slot keeps its exact box, so the
  // list does not flash a basket and then swap to a picture.
  if (awaitingImage) {
    return (
      <span
        className={`${classes} request-thumb--skeleton`}
        style={thumbStyle}
        aria-hidden="true"
      />
    );
  }

  return (
    <span
      className={`${classes} request-thumb--placeholder`}
      style={thumbStyle}
      aria-hidden="true"
    >
      <i className="bi bi-basket"></i>
    </span>
  );
}
