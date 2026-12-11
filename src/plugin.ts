import streamDeck from "@elgato/streamdeck";
import { PomodoroAction } from "./actions/pomodoro-action.js";

streamDeck.logger.setLevel("info");
streamDeck.actions.registerAction(new PomodoroAction());
streamDeck.connect();
