export const AMAZON_REKOGNITION_REGIONS = [
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'ap-south-1',
  'ap-northeast-1',
  'ap-northeast-2',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-southeast-5',
  'ap-southeast-7',
  'eu-central-1',
  'eu-west-1',
  'eu-west-2',
  'eu-south-2',
  'il-central-1',
  'sa-east-1',
  'us-gov-west-1',
] as const;

export type AmazonRekognitionRegion =
  (typeof AMAZON_REKOGNITION_REGIONS)[number];

export const AMAZON_REKOGNITION_CLASSIFIER_REGIONS =
  AMAZON_REKOGNITION_REGIONS;
export type AmazonRekognitionClassifierRegion = AmazonRekognitionRegion;

const supportedRegions = new Set<string>(AMAZON_REKOGNITION_REGIONS);

export const AMAZON_REKOGNITION_ENDPOINT_ERROR_CODES = [
  'unsupported_region',
] as const;
export type AmazonRekognitionEndpointErrorCode =
  (typeof AMAZON_REKOGNITION_ENDPOINT_ERROR_CODES)[number];

export class AmazonRekognitionEndpointError extends Error {
  constructor(readonly code: AmazonRekognitionEndpointErrorCode) {
    super('Amazon Rekognition endpoint configuration failed');
    this.name = 'AmazonRekognitionEndpointError';
  }
}

export const isAmazonRekognitionRegion = (
  value: string,
): value is AmazonRekognitionRegion => supportedRegions.has(value);

export const isAmazonRekognitionClassifierRegion =
  isAmazonRekognitionRegion;

export const buildAmazonRekognitionEndpoint = (region: string): URL => {
  if (!isAmazonRekognitionRegion(region)) {
    throw new AmazonRekognitionEndpointError('unsupported_region');
  }
  return new URL(`https://rekognition.${region}.amazonaws.com/`);
};

export const buildAmazonRekognitionClassifierEndpoint =
  buildAmazonRekognitionEndpoint;
