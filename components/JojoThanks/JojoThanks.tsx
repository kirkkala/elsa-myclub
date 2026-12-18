"use client"

import Box from "@mui/material/Box"
import Paper from "@mui/material/Paper"
import { keyframes } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import { useEffect, useRef, useState } from "react"

// Warm jokes about the team manager's ("jojo") job; one is picked per download
export const JOJO_JOKES = [
  "”Monelta se peli alkaa?” Vastaus löytyy kohta MyClubista. Sinulta kysytään silti.",
]

// The ball falls in from above the card and dribbles to rest, each bounce lower than the last
const dropIn = keyframes`
  0% { transform: translateY(-64px); opacity: 0; animation-timing-function: ease-in; }
  6% { opacity: 1; }
  22% { transform: translateY(0); animation-timing-function: ease-out; }
  36% { transform: translateY(-26px); animation-timing-function: ease-in; }
  50% { transform: translateY(0); animation-timing-function: ease-out; }
  61% { transform: translateY(-14px); animation-timing-function: ease-in; }
  72% { transform: translateY(0); animation-timing-function: ease-out; }
  80% { transform: translateY(-7px); animation-timing-function: ease-in; }
  88% { transform: translateY(0); animation-timing-function: ease-out; }
  94% { transform: translateY(-3px); animation-timing-function: ease-in; }
  100% { transform: translateY(0); opacity: 1; }
`

const fadeUp = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
`

const FOLLOW_TRANSITION = "transform 0.4s ease-out"
// Runs into the wall, rebounds a little and settles against it, without ever passing it
const WALL_BOUNCE_TRANSITION =
  "transform 0.8s linear(0, 0.22 15%, 0.6 35%, 1 55%, 0.94 62%, 0.92 70%, 0.94 78%, 1 85%, 0.985 89%, 0.98 92.5%, 0.985 96%, 1)"

interface JojoThanksProps {
  eventCount: number
}

// Shown after a successful download: a small joke and a sincere thank-you
export default function JojoThanks({ eventCount }: JojoThanksProps) {
  // Picked once per mount; the parent remounts this for every new download
  const [joke] = useState(() => JOJO_JOKES[Math.floor(Math.random() * JOJO_JOKES.length)])
  const cardRef = useRef<HTMLDivElement>(null)
  const ballRef = useRef<HTMLSpanElement>(null)

  // The ball rolls along its line to below or above wherever the mouse is on the page.
  // Styled directly, so moving the mouse doesn't re-render anything.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return

    let lastX = 0

    const rollBallTo = (event: PointerEvent): void => {
      const card = cardRef.current
      const ball = ballRef.current
      if (event.pointerType !== "mouse" || !card || !ball) return

      // The ball's edge may touch the inside of the card's border, no further
      const reach = (card.clientWidth - ball.offsetWidth) / 2
      const cardBox = card.getBoundingClientRect()
      const fromCenter = event.clientX - (cardBox.left + cardBox.width / 2)
      const x = Math.max(-reach, Math.min(reach, fromCenter))
      if (x === lastX) return
      lastX = x

      // One full turn per circumference travelled, so the ball rolls rather than slides
      const turn = (x / (Math.PI * ball.offsetWidth)) * 360
      ball.style.transition = Math.abs(x) === reach ? WALL_BOUNCE_TRANSITION : FOLLOW_TRANSITION
      ball.style.transform = `translateX(${String(x)}px) rotate(${String(turn)}deg)`
    }

    window.addEventListener("pointermove", rollBallTo)
    return () => window.removeEventListener("pointermove", rollBallTo)
  }, [])

  // The card appears below the download button, often under the fold: bring it fully into view
  useEffect(() => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    cardRef.current?.scrollIntoView?.({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
    })
  }, [])

  return (
    <Paper
      ref={cardRef}
      role="status"
      variant="outlined"
      sx={{
        mt: 3,
        // Breathing room below the card when it is scrolled into view
        scrollMarginBottom: "24px",
        p: { xs: 2.5, sm: 3 },
        textAlign: "center",
        borderColor: "primary.main",
        overflow: "hidden",
        animation: `${fadeUp} 0.4s ease-out both`,
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
      }}
    >
      <Box
        aria-hidden
        sx={{
          fontSize: "2.5rem",
          lineHeight: 1,
          mb: 1.5,
          display: "inline-block",
          // Waits a moment first, so the drop isn't lost behind the browser's save dialog
          animation: `${dropIn} 1.8s 0.6s both`,
          "@media (prefers-reduced-motion: reduce)": { animation: "none" },
        }}
      >
        <Box
          ref={ballRef}
          component="span"
          sx={{
            display: "inline-block",
            // The easing makes the ball trail the mouse a little
            transition: FOLLOW_TRANSITION,
          }}
        >
          🏀
        </Box>
      </Box>
      <Typography variant="h2" sx={{ mb: 0.5 }}>
        Kolmonen – pelkkää nailonia!
      </Typography>
      <Typography sx={{ mb: 2, fontWeight: 500 }}>
        {eventCount} {eventCount === 1 ? "tapahtuma" : "tapahtumaa"} valmiina MyClubiin
      </Typography>
      <Typography sx={{ mb: 2, fontStyle: "italic" }}>{joke}</Typography>
      <Typography color="text.secondary" sx={{ mb: 0 }}>
        Ihan oikeasti: kiitos, että teet tätä. Yhtään ottelua ei pelattaisi ilman joukkueenjohtajia
        – pelaajat pääsevät kentälle, koska joku hoitaa kaiken muun. Se joku olet sinä. ❤️
      </Typography>
    </Paper>
  )
}
