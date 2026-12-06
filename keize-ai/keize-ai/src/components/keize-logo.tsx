import Image from "next/image";

export function KeizeLogo({
  size = 24,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <Image
        src="/logo.png"
        alt={showWordmark ? "" : "KEIZE AI"}
        width={size}
        height={size}
        className="shrink-0 dark:hidden"
        priority
      />
      <Image
        src="/logo-white.png"
        alt={showWordmark ? "" : "KEIZE AI"}
        width={size}
        height={size}
        className="hidden shrink-0 dark:block"
        priority
      />
      {showWordmark && (
        <span className="font-semibold tracking-tight text-foreground text-base">
          KEIZE <span className="text-primary">AI</span>
        </span>
      )}
    </div>
  );
}
