// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { doc, getDoc } from "firebase/firestore";
import RequestThumb from "./RequestThumb";

vi.mock("../firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_db, collection, id) => ({ __type: "listing", id })),
  getDoc: vi.fn(),
}));

const BUSINESS_NAME = "Green Leaf Cafe";
const FOOD_NAME = "Prepared sandwiches";

// Every test uses its own listing id, so the module-level image cache cannot
// leak a photo (or a "no photo" answer) from one case into another.
function makeRequest(overrides = {}) {
  return {
    id: "request-1",
    foodName: FOOD_NAME,
    businessName: BUSINESS_NAME,
    listingId: "listing-1",
    ...overrides,
  };
}

function listingSnapshot(image) {
  return { exists: () => true, data: () => ({ image }) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("RequestThumb", () => {
  it("uses the image copied onto the request without reading the listing", () => {
    const request = makeRequest({
      image: "data:image/png;base64,request-photo",
      listingId: "listing-direct-1",
    });

    render(<RequestThumb request={request} />);

    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("src", "data:image/png;base64,request-photo");
    expect(image).toHaveClass("request-thumb");
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("falls back to the listing photo when the request has none", async () => {
    getDoc.mockResolvedValue(listingSnapshot("https://example.com/a.jpg"));
    const request = makeRequest({ listingId: "listing-a1" });

    render(<RequestThumb request={request} />);

    await waitFor(() => {
      expect(screen.getByRole("img")).toHaveAttribute(
        "src",
        "https://example.com/a.jpg",
      );
    });

    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Prepared sandwiches from Green Leaf Cafe",
    );
    expect(getDoc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith(expect.anything(), "foodListings", "listing-a1");
  });

  it("shows the basket placeholder when there is neither an image nor a listing", () => {
    const request = makeRequest({ listingId: undefined });

    const { container } = render(<RequestThumb request={request} />);

    expect(container.querySelector("img")).toBeNull();
    const placeholder = container.querySelector(".request-thumb--placeholder");
    expect(placeholder).not.toBeNull();
    expect(placeholder).toHaveAttribute("aria-hidden", "true");
    expect(placeholder.querySelector(".bi-basket")).not.toBeNull();
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("stays on the placeholder when the listing read is denied", async () => {
    getDoc.mockRejectedValue(
      Object.assign(new Error("Missing or insufficient permissions."), {
        code: "permission-denied",
      }),
    );
    const request = makeRequest({ listingId: "listing-denied-1" });

    const { container } = render(<RequestThumb request={request} />);

    // The read must be swallowed: an escaping rejection is reported by vitest as
    // an unhandled error and fails the run.
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(getDoc).toHaveBeenCalledTimes(1));

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".request-thumb--placeholder")).not.toBeNull();
  });

  it("reads a shared listing once and reuses the photo for sibling cards", async () => {
    getDoc.mockResolvedValue(listingSnapshot("https://example.com/cache.jpg"));

    const { container } = render(
      <>
        <RequestThumb request={makeRequest({ id: "request-1", listingId: "listing-cache-1" })} />
        <RequestThumb
          request={makeRequest({
            id: "request-2",
            foodName: "Vegetable soup",
            listingId: "listing-cache-1",
          })}
        />
      </>,
    );

    await waitFor(() => {
      expect(container.querySelectorAll("img")).toHaveLength(2);
    });
    expect(container.querySelectorAll('img[src="https://example.com/cache.jpg"]')).toHaveLength(2);
    expect(getDoc).toHaveBeenCalledTimes(1);
  });

  it("swaps to the placeholder when the image fails to load", () => {
    const request = makeRequest({
      image: "https://example.com/broken.jpg",
      listingId: "listing-broken-1",
    });

    const { container } = render(<RequestThumb request={request} />);

    fireEvent.error(screen.getByRole("img"));

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".request-thumb--placeholder")).not.toBeNull();
  });

  it("keeps the CSS default size unless a pixel size is given", () => {
    const request = makeRequest({
      image: "data:image/png;base64,sized",
      listingId: "listing-sized-1",
    });

    const { container: plain, unmount } = render(<RequestThumb request={request} />);
    expect(plain.querySelector("img")).not.toHaveAttribute("style");
    unmount();

    const { container: sized } = render(<RequestThumb request={request} size={64} />);
    const image = sized.querySelector("img");
    expect(image).toHaveStyle({ width: "64px", height: "64px" });
  });

  it("shows a skeleton block while the listing lookup is in flight", async () => {
    let resolveRead;
    getDoc.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );
    const request = makeRequest({ listingId: "listing-skeleton-1" });

    const { container } = render(
      <RequestThumb request={request} size={64} className="card-thumb" />,
    );

    // No basket flash: the slot is a skeleton of the same box the photo will take.
    const skeleton = container.querySelector(".request-thumb--skeleton");
    expect(skeleton).not.toBeNull();
    expect(skeleton).toHaveClass("request-thumb");
    expect(skeleton).toHaveClass("card-thumb");
    expect(skeleton).toHaveStyle({ width: "64px", height: "64px" });
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".request-thumb--placeholder")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(getDoc).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRead(listingSnapshot("https://example.com/skeleton.jpg"));
    });

    await waitFor(() => {
      expect(container.querySelector("img")).toHaveAttribute(
        "src",
        "https://example.com/skeleton.jpg",
      );
    });
    expect(container.querySelector(".request-thumb--skeleton")).toBeNull();
    expect(container.querySelector(".request-thumb--placeholder")).toBeNull();
  });

  it("skips the skeleton when there is no listing to read", () => {
    const request = makeRequest({ listingId: undefined });

    const { container } = render(<RequestThumb request={request} />);

    expect(container.querySelector(".request-thumb--skeleton")).toBeNull();
    expect(container.querySelector(".request-thumb--placeholder")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("skips the skeleton when the photo is already cached", async () => {
    getDoc.mockResolvedValue(listingSnapshot("https://example.com/warm.jpg"));

    const first = render(
      <RequestThumb request={makeRequest({ id: "request-1", listingId: "listing-cache-2" })} />,
    );
    await waitFor(() => {
      expect(first.container.querySelector("img")).toHaveAttribute(
        "src",
        "https://example.com/warm.jpg",
      );
    });
    first.unmount();

    const second = render(
      <RequestThumb
        request={makeRequest({ id: "request-2", listingId: "listing-cache-2" })}
      />,
    );

    // The very first render of a sibling card already has the photo.
    expect(document.querySelectorAll(".request-thumb--skeleton")).toHaveLength(0);
    expect(second.container.querySelector(".request-thumb--placeholder")).toBeNull();
    expect(second.container.querySelector("img")).toHaveAttribute(
      "src",
      "https://example.com/warm.jpg",
    );
    expect(getDoc).toHaveBeenCalledTimes(1);
  });

  it("skips the skeleton when the request carries its own image", () => {
    const request = makeRequest({
      image: "data:image/png;base64,direct-photo",
      listingId: "listing-direct-2",
    });

    const { container } = render(<RequestThumb request={request} />);

    expect(container.querySelector(".request-thumb--skeleton")).toBeNull();
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "data:image/png;base64,direct-photo",
    );
    expect(getDoc).not.toHaveBeenCalled();
  });

  it("drops the skeleton for the placeholder when the listing has no photo", async () => {
    getDoc.mockResolvedValue(listingSnapshot(undefined));
    const request = makeRequest({ listingId: "listing-empty-3" });

    const { container } = render(<RequestThumb request={request} />);

    expect(container.querySelector(".request-thumb--skeleton")).not.toBeNull();

    await waitFor(() => {
      expect(container.querySelector(".request-thumb--skeleton")).toBeNull();
    });
    expect(container.querySelector(".request-thumb--placeholder")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
