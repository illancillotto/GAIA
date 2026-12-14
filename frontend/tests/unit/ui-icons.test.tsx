import { render } from "@testing-library/react";
import type { ComponentType, SVGProps } from "react";
import { describe, expect, test } from "vitest";

import * as icons from "@/components/ui/icons";

describe("ui icons", () => {
  test.each(Object.entries(icons))("%s renders a decorative svg", (_name, Icon) => {
    const Component = Icon as ComponentType<SVGProps<SVGSVGElement>>;
    const { container } = render(<Component className="h-4 w-4" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveClass("h-4");
    expect(svg.childElementCount).toBeGreaterThan(0);
  });
});
