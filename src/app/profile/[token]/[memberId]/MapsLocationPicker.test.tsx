import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MapsLocationPicker } from "./MapsLocationPicker";

const baseProps = {
  value: "",
  onChange: () => {},
  addressParts: [] as string[],
};

describe("MapsLocationPicker — empty state", () => {
  test("renders the Open Google Maps link with a search query built from address parts", () => {
    render(
      <MapsLocationPicker
        {...baseProps}
        addressParts={["Flat 5", "Some Building", "", "Ahmedabad", "Gujarat"]}
      />,
    );
    const open = screen.getByRole("link", { name: /open google maps/i }) as HTMLAnchorElement;
    expect(open.href).toContain("https://www.google.com/maps/search/");
    expect(open.href).toContain("query=Flat%205");
    expect(open.href).toContain("Ahmedabad");
    expect(open.target).toBe("_blank");
    expect(open.rel).toContain("noopener");
  });

  test("falls back to plain Maps URL when no address parts are typed", () => {
    render(<MapsLocationPicker {...baseProps} />);
    const open = screen.getByRole("link", { name: /open google maps/i }) as HTMLAnchorElement;
    expect(open.href).toBe("https://www.google.com/maps");
  });

  test("default helper text instructs the member how to share a pin", () => {
    render(<MapsLocationPicker {...baseProps} />);
    expect(screen.getByText(/tap your pin/i)).toBeInTheDocument();
    expect(screen.getByText(/copy link/i)).toBeInTheDocument();
  });

  test("does NOT render the geolocate button by default", () => {
    render(<MapsLocationPicker {...baseProps} />);
    expect(screen.queryByRole("button", { name: /current location|i'm at home/i })).toBeNull();
  });
});

describe("MapsLocationPicker — paste flow", () => {
  test("typing in the input fires onChange", () => {
    const onChange = vi.fn();
    render(<MapsLocationPicker {...baseProps} onChange={onChange} />);
    const input = screen.getByPlaceholderText(/paste maps link/i);
    fireEvent.change(input, { target: { value: "23.0225,72.5714" } });
    expect(onChange).toHaveBeenCalledWith("23.0225,72.5714");
  });

  test("a parsed coord pair shows a 'Pinned at' chip", () => {
    render(<MapsLocationPicker {...baseProps} value="23.0225, 72.5714" />);
    expect(screen.getByText(/pinned at/i)).toBeInTheDocument();
    expect(screen.getByText(/23\.0225°/)).toBeInTheDocument();
  });

  test("an unrecognised maps URL still shows 'Link saved' (not a hard reject)", () => {
    render(
      <MapsLocationPicker
        {...baseProps}
        value="https://maps.app.goo.gl/abc123XYZ"
      />,
    );
    expect(screen.getByText(/link saved/i)).toBeInTheDocument();
  });

  test("a Plus Code shows a 'Plus Code' chip", () => {
    render(<MapsLocationPicker {...baseProps} value="MQHM+8X" />);
    expect(screen.getByText(/plus code: MQHM\+8X/i)).toBeInTheDocument();
  });

  test("clear button (X) resets the value to empty", () => {
    const onChange = vi.fn();
    render(
      <MapsLocationPicker
        {...baseProps}
        value="https://maps.app.goo.gl/x"
        onChange={onChange}
      />,
    );
    const clear = screen.getByRole("button", { name: /clear pinned location/i });
    fireEvent.click(clear);
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("MapsLocationPicker — geolocate (residence)", () => {
  test("renders the geolocate button when showGeolocate is true", () => {
    render(<MapsLocationPicker {...baseProps} showGeolocate />);
    expect(screen.getByRole("button", { name: /current location/i })).toBeInTheDocument();
  });

  test("custom geolocateLabel is shown", () => {
    render(
      <MapsLocationPicker
        {...baseProps}
        showGeolocate
        geolocateLabel="I'm at home"
      />,
    );
    expect(screen.getByRole("button", { name: /i'm at home/i })).toBeInTheDocument();
  });

  test("on geolocation success, onChange is called with a Maps URL containing the coords", () => {
    const onChange = vi.fn();
    // Stub navigator.geolocation
    const getCurrentPosition = vi.fn((success) => {
      success({ coords: { latitude: 23.0225, longitude: 72.5714 } });
    });
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition },
      configurable: true,
    });

    render(
      <MapsLocationPicker
        {...baseProps}
        onChange={onChange}
        showGeolocate
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /current location/i }));

    expect(getCurrentPosition).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(
      "https://www.google.com/maps?q=23.022500,72.571400",
    );
  });

  test("on permission denied, an error message is shown and onChange is NOT called", () => {
    const onChange = vi.fn();
    const getCurrentPosition = vi.fn((_success, error) => {
      // Mock the GeolocationPositionError shape
      error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    });
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition },
      configurable: true,
    });

    render(
      <MapsLocationPicker
        {...baseProps}
        onChange={onChange}
        showGeolocate
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /current location/i }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/permission denied/i)).toBeInTheDocument();
  });
});
