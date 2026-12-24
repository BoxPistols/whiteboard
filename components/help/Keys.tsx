interface KeysProps {
  names: string[]
}

// キーの札。組み合わせは、押す順に並べる
export default function Keys({ names }: KeysProps) {
  return (
    <span className="flex flex-shrink-0 gap-1">
      {names.map((name) => (
        <kbd
          key={name}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-raised px-1 font-sans text-xs"
        >
          {name}
        </kbd>
      ))}
    </span>
  )
}
