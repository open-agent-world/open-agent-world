const AUDIO_SCHEMA = 'audio';
const DANCE_SCHEMA = 'dance';
const CAMERA_SCHEMA = 'camera';

export const getAudioPathByDanceId = (danceId: string) => {
  return `${AUDIO_SCHEMA}://${danceId}`;
};

export const getDancePathByDanceId = (danceId: string) => {
  return `${DANCE_SCHEMA}://${danceId}`;
};

export const getCameraPathByDanceId = (danceId: string) => {
  return `${CAMERA_SCHEMA}://${danceId}`;
};
