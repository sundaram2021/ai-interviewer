import { useId } from 'react';

// All parts share a local coordinate system, including the live LED strip.
// Scope the paint servers so both microphones can render independently.
export function StudioMicrophone() {
  const id = useId().replace(/:/g, '');
  const paint = (name: string) => `url(#${id}${name})`;
  const metal = (name: string, stops: string, vertical = false) => (
    <linearGradient id={id + name} x2={vertical ? 0 : 1} y2={vertical ? 1 : 0}>
      {stops.split(' ').map((pair) => {
        const [at, color] = pair.split(':');
        return <stop key={at} offset={at + '%'} stopColor={'#' + color} />;
      })}
    </linearGradient>
  );
  const capsule =
    'M154 228V81C154 18 194 -19 260 -19S366 18 366 81V228Q260 209 154 228Z';
  const housing =
    'M154 235Q260 216 366 235V385Q366 415 331 425Q265 442 189 425Q154 415 154 385Z';
  const mount = 'M154 297L168 419Q172 472 224 472H301Q352 472 358 421L373 297';
  return (
    <svg
      className="studio-mic"
      viewBox="0 0 520 520"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        {metal(
          'body',
          '0:596161 1:343a3b 4:24282a 12:15181b 21:0b0e0f 31:141719 46:26292b 63:393c40 72:33373a 81:23262a 92:15181a 97:343c3b 99:677087 100:202425'
        )}
        {metal(
          'rim',
          '0:373c3d 3:9ba4a4 7:464a4c 22:17191b 40:33383a 63:797e81 79:414646 91:1f2125 99:9ba6ba 100:383e3e'
        )}
        {metal(
          'shade',
          '0:00000000 51:00000000 87:00000032 90:00000076 100:020303fc',
          true
        )}
        {metal(
          'stand',
          '0:26292b 3:4e5356 14:35383b 28:1b1d20 62:0b0d0e 85:212326 97:0b0c0d 100:393b3d',
          true
        )}
        {metal(
          'wire',
          '0:090a0b 12:5b5d5e 38:f0f1f2 50:939697 71:474a4a 100:0b0b0b',
          true
        )}
        {metal('link', '0:17191a 18:e9ecee 45:afb1b2 80:4c4d4e 100:101111')}
        {metal(
          'shadow',
          '0:5d6365 3:a1a5ac 14:f3f4f7 25:c2c6cd 45:797b80 65:494d55 83:292e33 94:444c4b 99:b7c8ee 100:83968d'
        )}
        {metal(
          'crown',
          '0:ffffff77 8:e7e9f10d 32:00000000 82:00000033 100:050709cc',
          true
        )}
        {metal(
          'edge',
          '0:111417 29:101214 58:181a1d 81:575b5e 100:101213',
          true
        )}
        <pattern
          id={id + 'weave'}
          patternUnits="userSpaceOnUse"
          width="10"
          height="10"
          patternTransform="rotate(12)"
        >
          <rect width="10" height="10" fill="#07090b" />
          <path d="M0 0h10v2.8H0Z" fill={paint('wire')} />
          <path d="M0 5h10v2.8H0Z" fill={paint('wire')} />
          <path d="M0 0h2.8v10H0Z" fill={paint('link')} />
          <path d="M5 0h2.8v10H5Z" fill={paint('link')} />
          <path d="M4 0h5v2.8H4Z" fill={paint('wire')} />
          <path d="M0 5h4v2.8H0Z" fill={paint('wire')} />
        </pattern>
        <pattern
          id={id + 'ridges'}
          width="2"
          height="2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(20)"
        >
          <path d="M0 0V2" stroke="#080a0a" strokeWidth="1.5" />
        </pattern>
        <radialGradient id={id + 'occlusion'}>
          <stop offset=".5" stopColor="#000" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'face'}>
          <stop stopColor="#767b7e" />
          <stop offset=".92" stopColor="#35393d" />
          <stop offset=".97" stopColor="#777c80" />
          <stop offset="1" stopColor="#121315" />
        </radialGradient>
      </defs>
      <g transform="rotate(-33 260 260)">
        {/* Boom and suspension */}
        <g transform="translate(260 527) rotate(22)">
          <rect
            y="-19"
            width="234"
            height="38"
            rx="5"
            fill={paint('stand')}
            stroke="#414445"
          />
          <rect
            x="32"
            y="-22"
            width="26"
            height="44"
            rx="5"
            fill={paint('stand')}
            stroke="#0a0c0d"
            strokeWidth="3"
          />
        </g>
        <rect
          x="226"
          y="403"
          width="68"
          height="121"
          rx="8"
          fill={paint('body')}
          stroke="#090b0c"
          strokeWidth="3"
        />
        <circle
          cx="260"
          cy="526"
          r="39"
          fill={paint('edge')}
          stroke="#101113"
          strokeWidth="3"
        />
        <circle
          cx="260"
          cy="526"
          r="31"
          fill={paint('stand')}
          stroke="#52575b"
        />
        <path
          d={mount}
          stroke={paint('edge')}
          strokeWidth="34"
          strokeLinecap="round"
        />
        <path
          d={mount}
          stroke={paint('rim')}
          strokeWidth="11"
          transform="translate(10 -7)"
        />
        <path
          d={mount}
          stroke={paint('edge')}
          strokeWidth="9"
          transform="translate(10 -6)"
        />
        {/* Woven grille, satin housing and the light pipe */}
        <g style={{ isolation: 'isolate' }}>
          <path
            d={capsule}
            fill={paint('weave')}
            stroke="#797e7e"
            strokeWidth=".9"
          />
          <path
            d={capsule}
            fill={paint('shadow')}
            style={{ mixBlendMode: 'multiply' }}
          />
          <path d={capsule} fill={paint('crown')} />
        </g>
        <path d={housing} fill={paint('body')} />
        <path d={housing} fill={paint('shade')} />
        <path
          d="M154 390Q260 376 366 390Q364 433 260 433T154 390"
          fill="#050707"
          opacity=".52"
        />
        <path d="M153 235Q260 216 367 235" stroke="#08090a" strokeWidth="24" />
        <path
          d="M153 229Q260 210 367 229"
          stroke={paint('rim')}
          strokeWidth="11"
        />
        <path
          d="M153 224Q260 205 367 224"
          stroke="#e1e6e585"
          strokeWidth="1.5"
        />
        <path
          d="M153 238Q260 219 367 238"
          className="mic-led"
          strokeWidth="4.5"
        />
        <path
          d="M153 244Q260 225 367 244"
          stroke={paint('rim')}
          strokeWidth="5"
        />
        <ellipse
          cx="211"
          cy="308"
          rx="62"
          ry="72"
          fill={paint('occlusion')}
          opacity=".95"
        />
        <path
          d="M143 304L157 424Q162 474 223 477"
          stroke={paint('edge')}
          strokeWidth="24"
        />
        {/* Knurled tension dial with radial machining marks */}
        <g transform="translate(147 298) scale(.83 1)">
          <circle
            cx="17"
            r="47"
            fill={paint('stand')}
            stroke="#090a0a"
            strokeWidth="3"
          />
          <circle cx="17" r="46" fill={paint('ridges')} />
          <circle r="47" fill={paint('rim')} stroke="#141517" />
          <circle r="44" fill={paint('face')} />
          {Array.from({ length: 90 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${i * 4})`}
              d="M0 0L-1.6 -40H1.6Z"
              fill={`hsl(200 3% ${Math.round(39 + 32 * Math.cos(i * 0.41888 - 0.47))}%)`}
            />
          ))}
          {Array.from({ length: 20 }, (_, i) => (
            <circle
              key={i}
              r={2 * i + 2}
              stroke="#090b0e"
              strokeOpacity=".4"
              strokeWidth=".7"
            />
          ))}
        </g>
      </g>
    </svg>
  );
}
