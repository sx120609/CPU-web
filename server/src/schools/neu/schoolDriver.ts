import type { SchoolDriver } from "../drivers";
import * as academic from "./driver";
import { isNeuToken } from "./client";

/** 东北大学：经 WebVPN 的金智 EMAP 教务 + 统一认证（pass.neu.edu.cn）。 */
export const neuDriver: SchoolDriver = {
  schoolId: "neu",
  ownsToken: isNeuToken,
  academic,
  beginLogin: (signal) => academic.beginLogin(signal),
  submitLogin: (args, signal) => academic.submitLogin(args, signal),
};
