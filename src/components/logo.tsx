import { cn } from "@/lib/utils";

/** Silica mark. Inherits colour from `currentColor`; line weight stays constant at any size. */
export function Logo({
  className,
  strokeWidth = 1.75,
  ...props
}: React.SVGProps<SVGSVGElement> & { strokeWidth?: number }) {
  return (
    <svg
      viewBox="-330 -393 659 786"
      fill="none"
      aria-hidden="true"
      className={cn("h-7 w-auto", className)}
      {...props}
    >
      <path
        d="M114.5 -372L213.5 -332L308.5 -191L211.5 332L141.5 372L-252.5 275L-308.5 149L-264.5 -95ZM114.5 -372L157.5 -180L213.5 -332M-264.5 -95L-199.5 139L-252.5 275M-199.5 139L51.5 198L141.5 372M51.5 198L55.5 -50"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
