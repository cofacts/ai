import PeepModule from 'react-peeps'

import {
  getOpenPeepsBackgroundColor,
  sanitizeOpenPeepsData,
} from '@/lib/openPeeps'

// react-peeps is CommonJS with `__esModule`. Since this package is `"type": "module"`, Vite 8
// follows Node and makes the default import the whole `module.exports`
// (https://vite.dev/guide/migration), so the component is on `.default`. Tools that still apply
// the `__esModule` interop return the component itself, hence the check.
const Peep = (
  'default' in PeepModule ? PeepModule.default : PeepModule
) as typeof PeepModule

interface OpenPeepsAvatarProps {
  avatarData: string | null
  size: number
  name: string
  className?: string
}

export default function OpenPeepsAvatar({
  avatarData,
  size,
  name,
  className,
}: OpenPeepsAvatarProps) {
  const data = sanitizeOpenPeepsData(avatarData)
  const bg = getOpenPeepsBackgroundColor(data)
  const flip = data?.flip ?? false

  return (
    <div
      className={`rounded-full overflow-hidden flex items-center justify-center shrink-0 ${className ?? ''}`}
      style={{ width: size, height: size, backgroundColor: bg }}
      // A drawn picture: named like an <img alt>. A <div> may not carry a name without a role.
      // Without a name it is decorative, as <img alt=""> is: an unnamed role="img" fails axe.
      {...(name
        ? { role: 'img', 'aria-label': name, title: name }
        : { 'aria-hidden': true })}
    >
      <div
        style={{
          width: size,
          height: size,
          transform: `${flip ? 'scaleX(-1)' : 'scaleX(1)'} translateY(${size / 15}px)`,
        }}
      >
        <Peep
          accessory={data?.accessory as never}
          body={data?.body as never}
          face={data?.face as never}
          facialHair={data?.facialHair as never}
          hair={data?.hair as never}
          strokeColor="#000"
          style={{ width: '100%', height: '100%' }}
        />
      </div>
    </div>
  )
}
