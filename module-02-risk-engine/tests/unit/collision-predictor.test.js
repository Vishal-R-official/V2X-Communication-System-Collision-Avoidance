const { predict, classifySeverity } = require('../../src/collision-predictor');

describe('Collision Predictor', () => {
  it('should detect high risk head-on collision', () => {
    // Two vehicles on same lat, 100m apart on lon, driving at each other
    // ~1 degree lon is ~111,320m. 100m is ~0.000898 degrees.
    const A = { lat: 0, lon: 0,        speed: 50, heading: 90 }; // East
    const B = { lat: 0, lon: 0.000898, speed: 50, heading: 270 }; // West

    const result = predict(A, B);
    expect(result.riskScore).toBeGreaterThan(0.8);
    expect(result.alertType).toBe('collision_warning');
    expect(result.severity).toBe('critical'); // High risk, low TTC
  });

  it('should detect zero risk for stationary vehicles far apart', () => {
    const A = { lat: 0, lon: 0, speed: 0, heading: 0 };
    const B = { lat: 1, lon: 1, speed: 0, heading: 0 };

    const result = predict(A, B);
    expect(result.riskScore).toBe(0.0);
    expect(result.severity).toBe('low');
  });

  it('should classify severity correctly based on risk and ttc', () => {
    expect(classifySeverity(0.95, 1)).toBe('critical');
    expect(classifySeverity(0.3, 1)).toBe('critical'); // low risk but imminent
    expect(classifySeverity(0.8, 10)).toBe('high');
    expect(classifySeverity(0.6, 10)).toBe('medium');
    expect(classifySeverity(0.2, 10)).toBe('low');
  });
});
