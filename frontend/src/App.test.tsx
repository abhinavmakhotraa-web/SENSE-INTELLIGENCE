import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("SENSE INTELLIGENCE dashboard shell", () => {
  it("renders the workspace and identifies preview figures as illustrative", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /good morning/i })).toBeInTheDocument();
    expect(screen.getByText(/illustrative figures are shown/i)).toBeInTheDocument();
  });

  it("allows switching the resource chart", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /water consumption/i }));
    expect(screen.getByRole("heading", { name: /water usage/i })).toBeInTheDocument();
  });

  it("allows changing the chart time range", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "30D" }));
    expect(screen.getByRole("button", { name: "30D" })).toHaveClass("selected");
  });
});
