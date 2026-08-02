export const AMAZON_REKOGNITION_CLASSIFIER_REGIONS = [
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

export type AmazonRekognitionClassifierRegion =
  (typeof AMAZON_REKOGNITION_CLASSIFIER_REGIONS)[number];

const supportedRegions = new Set<string>(
  AMAZON_REKOGNITION_CLASSIFIER_REGIONS,
);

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

export const isAmazonRekognitionClassifierRegion = (
  value: string,
): value is AmazonRekognitionClassifierRegion => supportedRegions.has(value);

export const buildAmazonRekognitionClassifierEndpoint = (
  region: string,
): URL => {
  if (!isAmazonRekognitionClassifierRegion(region)) {
    throw new AmazonRekognitionEndpointError('unsupported_region');
  }
  return new URL(`https://rekognition.${region}.amazonaws.com/`);
};
