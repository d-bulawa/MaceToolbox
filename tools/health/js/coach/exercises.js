// Exercise guide: for each exercise of the plan generator its drawing, three short steps and the muscle zones
// it trains. Keyed by the English name used in plan.js. `figure` is a file in figures/ (start and end pose,
// drawn by ui/figure.js); `captions` names the two poses when they are not start and end; `hold` = one pose.
// The steps must describe what the drawing shows (equipment, grip, stance).

import { L } from "./plan.js";

export const EXERCISES = {
  "Biceps Curl": {
    zones: ["biceps", "forearms"],
    figure: "biceps-curl",
    steps: [L("Stand tall, dumbbells at your sides, palms facing forward."), L("Keep your elbows close to your body and curl the weights up to your shoulders."), L("Lower them slowly until your arms are straight again.")],
  },
  "Hammer Curl": {
    zones: ["biceps", "forearms"],
    figure: "hammer-curl",
    steps: [L("Hold the dumbbells at your sides, palms facing each other."), L("Curl them up without turning your wrists, elbows stay still."), L("Lower slowly and keep your shoulders relaxed.")],
  },
  "Triceps Dips": {
    zones: ["triceps", "shoulders", "chest"],
    figure: "triceps-dips",
    steps: [L("Hands on the edge of a bench behind you, legs straight, heels on a second bench. Easier: feet on the floor, knees bent."), L("Bend your elbows straight back and lower your hips until your upper arms are level."), L("Press back up until your arms are straight.")],
  },
  "Overhead Triceps Extension": {
    zones: ["triceps", "shoulders"],
    figure: "overhead-triceps-extension",
    steps: [L("Hold one dumbbell with both hands above your head."), L("Lower it behind your head by bending only the elbows."), L("Straighten your arms again, ribs down and core tight.")],
  },
  "Bench Press": {
    zones: ["chest", "triceps", "shoulders"],
    figure: "bench-press",
    steps: [L("Lie on the bench, feet flat on the floor, grip the bar a bit wider than your shoulders."), L("Lower the bar to the middle of your chest with control."), L("Press it back up until your arms are straight, without locking hard.")],
  },
  "Incline Dumbbell Press": {
    zones: ["chest", "shoulders", "triceps"],
    figure: "incline-dumbbell-press",
    steps: [L("Sit on a bench set to about 30 to 45 degrees, dumbbells at chest height."), L("Press them up until your arms are straight above your shoulders."), L("Lower slowly until your elbows are just below the bench.")],
  },
  "Push-Ups": {
    zones: ["chest", "triceps", "shoulders", "core"],
    figure: "push-ups",
    steps: [L("Hands under your shoulders, body in one straight line from head to heels."), L("Lower your chest towards the floor, elbows at about 45 degrees."), L("Push back up. Too hard? Put your knees down.")],
  },
  "Pull-Ups": {
    zones: ["upperBack", "biceps", "forearms"],
    figure: "pull-ups",
    steps: [L("Hang from the bar, hands a bit wider than your shoulders."), L("Pull your shoulder blades down and lift your chest towards the bar."), L("Lower yourself slowly until your arms are straight.")],
  },
  "Bent-Over Row": {
    zones: ["upperBack", "biceps", "lowerBack"],
    figure: "bent-over-row",
    steps: [L("Hinge at the hips with a flat back, knees slightly bent, weights hanging."), L("Pull the weights to your lower ribs, elbows close to your body."), L("Lower them with control, your back stays still.")],
  },
  "Lat Pulldown": {
    zones: ["upperBack", "biceps"],
    figure: "lat-pulldown",
    steps: [L("Sit with your thighs under the pads, grip the bar wide."), L("Pull the bar down to your upper chest, leaning back only a little."), L("Let it rise slowly until your arms are straight.")],
  },
  "Shoulder Press": {
    zones: ["shoulders", "triceps"],
    figure: "shoulder-press",
    steps: [L("Stand tall, dumbbells at shoulder height, palms facing forward."), L("Press them overhead until your arms are straight."), L("Lower back to shoulder height without arching your back.")],
  },
  "Lateral Raise": {
    zones: ["shoulders"],
    figure: "lateral-raise",
    steps: [L("Stand with light dumbbells at your sides, elbows slightly bent."), L("Raise your arms out to the sides up to shoulder height."), L("Lower them slowly, do not swing.")],
  },
  "Face Pull": {
    zones: ["shoulders", "upperBack"],
    figure: "face-pull",
    steps: [L("Set a rope just above face height and step back until your arms are straight."), L("Pull the rope towards your face, elbows high and wide."), L("Squeeze your shoulder blades, then return slowly.")],
  },
  "Squat": {
    zones: ["quads", "glutes", "hamstrings", "core"],
    figure: "squat",
    steps: [L("Feet a bit wider than your shoulders, toes slightly out, bar resting on your upper back."), L("Push your hips back and bend your knees until your thighs are about level."), L("Drive up through your whole foot, knees in line with your toes.")],
  },
  "Romanian Deadlift": {
    zones: ["hamstrings", "glutes", "lowerBack"],
    figure: "romanian-deadlift",
    steps: [L("Stand tall, a dumbbell in each hand at your thighs, knees soft."), L("Push your hips back and lower the weights close to your legs, back flat."), L("Stop when you feel your hamstrings stretch, then stand up again.")],
  },
  "Lunges": {
    zones: ["quads", "glutes", "hamstrings"],
    figure: "lunges",
    steps: [L("Stand tall, a dumbbell in each hand."), L("Take a long step forward and lower your back knee towards the floor."), L("Push off the front foot and step back to the start, then switch legs.")],
  },
  "Calf Raises": {
    zones: ["calves"],
    figure: "calf-raises",
    steps: [L("Stand on the floor or with the balls of your feet on a step, hold on to something for balance."), L("Rise up onto your toes as high as you can."), L("Pause at the top, then lower your heels slowly.")],
  },
  "Plank": {
    zones: ["core", "shoulders"],
    figure: "plank", hold: true,
    steps: [L("Forearms on the floor, elbows under your shoulders."), L("Lift your body into one straight line, squeeze glutes and belly."), L("Hold and breathe calmly; stop before your hips sag.")],
  },
  "Hanging Leg Raise": {
    zones: ["core"],
    figure: "hanging-leg-raise",
    steps: [L("Hang from a bar with straight arms."), L("Lift your legs in front of you up to hip height without swinging."), L("Lower them slowly. Easier: bend your knees.")],
  },
  "Russian Twist": {
    zones: ["core"],
    figure: "russian-twist", captions: [L("One Side"), L("Other Side")],
    steps: [L("Sit with knees bent, lean back slightly, feet on or just above the floor."), L("Hold a weight in both hands and turn your upper body to one side."), L("Turn to the other side, keep your back long.")],
  },
};

// Tips for sessions without exercises, by kind.
export const KIND_TIPS = {
  run: [L("Start slower than you think, the first minutes are a warm-up."), L("On easy runs you should still be able to talk."), L("Finish with five minutes of walking and light stretching.")],
  cardio: [L("Warm up for five minutes before the hard parts."), L("Keep a steady rhythm and breathe calmly."), L("Cool down slowly at the end.")],
  mobility: [L("Move slowly and without pain."), L("Hold each stretch for about 30 seconds and breathe."), L("Do both sides evenly.")],
  strength: [L("Warm up with five minutes of light cardio and a light first set."), L("Clean technique before heavy weight."), L("Rest one to two minutes between sets.")],
};
