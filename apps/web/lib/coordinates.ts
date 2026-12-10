export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type StoreLocationPickerProps = {
  value?: Coordinates | null;
  onChange: (coordinates: Coordinates | null) => void;
  disabled?: boolean;
};

export const nicaraguaCenter: Coordinates = {
  latitude: 12.8654,
  longitude: -85.2072,
};
