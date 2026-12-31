// Расписание: раз в пять минут смотрит на «будильник» и будит базу, только если есть дело.
import { runTasks } from '../../src/tasks.js';
import { makeEnv } from '../../src/platform.js';

export default async () => {
  await runTasks(makeEnv());
};

export const config = { schedule: '*/5 * * * *' };
